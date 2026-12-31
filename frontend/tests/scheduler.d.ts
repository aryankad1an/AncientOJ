/** What the tests use of React's own scheduler, which comes with no types. */
declare module "scheduler" {
  export const unstable_IdlePriority: number;
  export function unstable_scheduleCallback(priority: number, work: () => void): unknown;
}
