// A timer, a clean-up or a startup step has no caller to catch what it throws, and one uncaught
// error ends the core with every agent in it. These log it instead and carry on.
export async function safely(failure: string, run: () => unknown): Promise<void> {
  try {
    await run();
  } catch (error) {
    console.error(failure, error);
  }
}

// The same for a callback that must finish in place, such as a timer's.
export const guarded = (failure: string, run: () => void) => () => {
  try {
    run();
  } catch (error) {
    console.error(failure, error);
  }
};
