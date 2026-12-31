/** Every wait and every press in the tests ends with React idle: what it was told of is on the page, its effects run. */
import { configure, getConfig } from "@testing-library/react";
import { unstable_IdlePriority as idle, unstable_scheduleCallback as schedule } from "scheduler";

const { asyncWrapper } = getConfig();

/** React's work comes first, so this has its turn only once there is none left. */
const settled = () => new Promise<void>((done) => void schedule(idle, () => done()));

configure({
  // a wait ends as soon as it may, so this is only how long a slow machine is given
  asyncUtilTimeout: 10_000,
  asyncWrapper: (what) =>
    asyncWrapper(async () => {
      const got = await what();
      await settled();
      return got;
    }),
});
