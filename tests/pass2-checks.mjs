// PASS/FAIL lines for the QA pass 2 scripts. Each line prints what was observed.
export function checker() {
  const state = { failures: 0 };
  state.check = (name, ok, observed = '') => {
    if (!ok) state.failures++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${observed !== '' ? `  -- observed: ${observed}` : ''}`);
    return ok;
  };
  return state;
}
