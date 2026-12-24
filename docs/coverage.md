# Phones and browsers: what has been tried

"Automatic" means a test runs it on every pull request. "By hand" means nobody has tried it on the real thing yet.

| What | How | State |
|---|---|---|
| Android phone size, 390×844, Chrome | Automatic, every suite | Works |
| Small phone, 320×568 | Automatic (`stage12-tours`, `stage12-start`) | Works |
| Phone on its side, 844×390 | Automatic (`stage12-tours`) | Works |
| Tablet and desktop, 1280×800, Chrome | Automatic (`stage15b`, `stage15c`, `stage15d`) and pictures of 72 screens | Works |
| Slow processor (four times slower) | Automatic (`stage11-perf`, `stage13b-game`) | Works |
| Slow network, no network, lost answers | Automatic (`stage13-order`, `stage12-live-gap`, `stage15d-learn`) | Works |
| Storage blocked (private window) | Read in code: every read and write is guarded | By hand still to do |
| Wrong phone clock | The app takes the time from the server | Automatic for the market and the garden |
| New version arriving | Automatic (`stage4-update`): waits until nothing is half done | Works |
| Keyboard only, screen reader names | Automatic checks on 44 screens (`stage15d-learn`) | A person with a screen reader still to try |
| Installed on an iPhone, Safari, push on iPhone | Needs a real phone | By hand still to do |
| Installed on Android, single-colour badge | Needs a real phone | By hand still to do |
| Firefox | Not in the test machine | By hand still to do |

By-hand round, about 30 minutes per phone: log in, add money, buy, sell, finish a lesson, close the app during a quiz, turn on flight mode, install, allow alerts, open an alert.
