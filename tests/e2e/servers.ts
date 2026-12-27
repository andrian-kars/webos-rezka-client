// Each Playwright worker has a dev server of its own, as the demo service keeps one state for all its visitors.
const index = Number(process.env.TEST_PARALLEL_INDEX ?? 0)
export const ports = (worker: number) => ({ web: 5173 + 10 * worker, service: 5174 + 10 * worker })
export const site = `http://127.0.0.1:${ports(index).web}`
export const backend = `http://127.0.0.1:${ports(index).service}`
