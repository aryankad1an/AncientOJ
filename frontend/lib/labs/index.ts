/**
 * The tools a problem is built with: the format verifier, the input
 * validator, the program frames and the rest. Every rule lives in these
 * modules; the UI renders what they return and holds no parsing of its own.
 * The frame tables and the quantity readers' internals stay behind this index.
 */
export {
  ALPHABETS,
  BUILTINS,
  FIELDS,
  GUIDES,
  LABS,
  LAB_LIMITS,
  PROJECT_TYPES,
  SYNTAX,
  TABS,
  builtinById,
  toleranceOk,
  byGroup,
  checkerLabel,
  fieldDesc,
  fieldHint,
  originLabel,
  sampleResolve,
  type Frame,
  type Recipe,
} from "./vocab";
export { repeatAt } from "./quantities";
export * from "./model";
export { fullName, testNames } from "./names";
export * from "./verify";
export * from "./programs";
export * from "./library";
export * from "./validate";
export * from "./preview";
