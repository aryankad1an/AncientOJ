"""GraphQL over JSON. FastAPI runs the synchronous DB and judge calls in a worker."""
import logging

from fastapi import APIRouter, Request, Response
from graphql import (
    GraphQLError,
    NoSchemaIntrospectionCustomRule,
    execute_sync,
    get_operation_ast,
    parse,
    specified_rules,
    validate,
)
from graphql.language import FieldNode, FragmentDefinitionNode, FragmentSpreadNode, OperationType
from pydantic import BaseModel, Field

from app.api.deps import Address, Db, Device, Reader, Token
from app.core.errors import Refusal
from app.graph.resolvers import Context, schema
from app.services import accounts

router = APIRouter(tags=["graphql"])
log = logging.getLogger(__name__)
MAX_BODY = 2 * 1024 * 1024
LARGE_WRITES = {"patchProject", "publishProject", "uploadProjectFile"}
# these have limits of their own, and a full network is told to sign in
WAYS_IN = {"signIn", "signUp"}
RULES = [*specified_rules, NoSchemaIntrospectionCustomRule]


class RequestBody(BaseModel):
    query: str = Field(min_length=1, max_length=65536)
    variables: dict | None = None
    operationName: str | None = None


def check_budget(document, operation):
    """Count fragment uses, including repeated spreads, before evaluating any resolver."""
    fragments = {d.name.value: d for d in document.definitions if isinstance(d, FragmentDefinitionNode)}
    roots = []
    count = aliases = 0

    def walk(selection_set, depth, root=True):
        nonlocal count, aliases
        for node in selection_set.selections:
            count += 1
            if count > 512 or depth > 24:
                raise GraphQLError("query is too complex")
            if isinstance(node, FragmentSpreadNode):
                fragment = fragments.get(node.name.value)
                if fragment:
                    walk(fragment.selection_set, depth + 1, root)
                continue
            if isinstance(node, FieldNode):
                if node.alias:
                    aliases += 1
                if root:
                    roots.append(node.name.value)
            if node.selection_set:
                walk(node.selection_set, depth + 1, root and not isinstance(node, FieldNode))

    walk(operation.selection_set, 0)
    # Fragments at the root also count, including aliased mutations.
    limit = 1 if operation.operation == OperationType.MUTATION else 8
    if not roots or aliases > 16 or len(roots) > limit:
        raise GraphQLError("too many fields or aliases")
    return roots


def error_body(status: int, message: str):
    return {"errors": [{"message": message, "extensions": {"status": status}}]}


def failure(response, status, message):
    response.status_code = status
    return error_body(status, message)


def public_error(error):
    if error.extensions.get("status"):
        return error.formatted
    # Variable coercion errors may quote the supplied value (including passwords).
    if error.path is None:
        return {"message": "invalid GraphQL variables", "extensions": {"status": 422}}
    log.error("GraphQL resolver failed at %s", error.path, exc_info=error.original_error)
    return {"message": "the request could not be completed", "extensions": {"status": 500}}


@router.post("/graphql")
def graphql(body: RequestBody, request: Request, response: Response, db: Db, user: Reader, address: Address,
            token: Token = None, device: Device = None):
    response.headers["Cache-Control"] = "private, no-store"
    try:
        document = parse(body.query, max_tokens=3000)
        operation = get_operation_ast(document, body.operationName)
        if not operation or operation.operation == OperationType.SUBSCRIPTION:
            return failure(response, 400, "select a query or mutation by operationName")
        roots = check_budget(document, operation)
        if operation.operation != OperationType.MUTATION or roots[0] not in WAYS_IN:
            accounts.count_request(user, address, len(roots))
        if int(request.headers.get("content-length", 0)) > MAX_BODY and not (
            operation.operation == OperationType.MUTATION and roots[0] in LARGE_WRITES
        ):
            return failure(response, 413, "that is too long")
        errors = validate(schema, document, RULES, max_errors=10)
        if errors:
            response.status_code = 400
            return {"errors": [e.formatted for e in errors]}
        if user and operation.operation == OperationType.MUTATION:
            accounts.count_change(user)
        result = execute_sync(
            schema, document, context_value=Context(db, user, response, token, address, device),
            variable_values=body.variables, operation_name=body.operationName, max_coercion_errors=5,
        )
    except RecursionError:
        return failure(response, 400, "query is too deep")
    except GraphQLError as e:
        return failure(response, 400, e.message)
    except Refusal as e:
        return failure(response, e.status, e.detail)
    if result.errors:
        return {"data": result.data, "errors": [public_error(e) for e in result.errors]}
    return {"data": result.data}
