/**
 * The tools a problem is built with: the constraint verifier, the input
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
  PROJECT_TYPES,
  PROSE,
  SYNTAX,
  TABS,
  builtinById,
  byGroup,
  checkerLabel,
  fieldDesc,
  fieldHint,
  originLabel,
  proseLabel,
  sampleResolve,
  type Frame,
  type Recipe,
} from "./vocab";
export { boundMap, fieldNames, repeatAt } from "./quantities";
export * from "./model";
export * from "./notation";
export * from "./verify";
export * from "./programs";
export * from "./validate";
export * from "./preview";
export * from "./standin";
