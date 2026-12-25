# Start screen: choose first, then the tour or game opens

Asked by Yesh on 26 December 2026. Screens only: no database, settings or legal text changed.

- **Before:** the start screen always showed the parent tour, with a small "Parent tour / Teen game" switch. The
  "I'm a parent" and "I'm a teen" buttons skipped both and went to log in or join.
- **Now:** the first screen only asks who is here. "I'm a parent" opens the parent tour straight away and "I'm a
  teen" opens the teen game. "Create account" or "Join with a code", and "Log in", sit along the bottom from the
  start, so nobody has to finish the tour or game. On a phone where that person has logged in before, "Log in" comes first.
- The choice is in the address (`/?for=parents`, `/?for=teens`): the phone's Back button returns to the choice, and
  the teen's "Ask my parent" link still opens the parent tour. Nothing is saved on the phone for it.
- The demo code button is on the first screen.
- **Trade-off:** someone who is logged out needs one more tap to reach the log-in page. People who stay logged in never see this screen.

Tests changed to the new flow: `stage12-start`, `stage13b-game`, `stage10-ui`, `stage1-ui`.
