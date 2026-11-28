# Baseball IQ

An interactive trainer for young ballplayers (13–14 / big field). It teaches where to be on every play.

**Play it:** https://jpkday.github.io/baseball-iq/

## Modes

- **Know your job.** A situation plays out on an animated field. You're assigned a position and pick your job, or tap the spot where you should go. Then all nine fielders move, color-coded by role: field it, cut-off/relay, cover, back up.
- **Quick decisions.** Where's the throw, do you run, is it an infield fly, can the batter run on a dropped third strike, and situational hitting.
- **Mixed round.** A bit of both.
- **Playbook.** Study mode for all 34 situations: singles, extra-base hits, first & third, shallow flies, bunts and the wheel play. Pick a position to see that player's job on every play.
- **Stats.** Accuracy by position and category, best streak, and the plays you miss most. Missed plays come up more often in later rounds.

Progress is saved in the browser (localStorage), so each device keeps its own stats.

## Tech

Static HTML/CSS/vanilla JS modules. No build step. Hosted on GitHub Pages.

```
index.html, styles.css
js/field.js        SVG field, fielder targets, play animation
js/situations.js   defensive situations (jobs, targets, throws, runner advances)
js/decisions.js    quick-decision questions
js/app.js          screens, quiz logic, stats
```

Run locally: `python3 -m http.server` and open http://localhost:8000.

### Adding a situation

Add an entry to `SITUATIONS` in `js/situations.js`. Each position gets `j(role, target, text)`. Target helpers are documented at the top of the file, e.g. `['cut', '3B', 0.45]` puts a cut-off man 45% of the way from third base toward the ball.
