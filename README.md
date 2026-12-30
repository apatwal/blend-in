# Blend In

A multiplayer party game for the browser. One player is the detective, watching from above. Everyone else hides in a town square, a school, a museum or a two-storey gallery full of identical NPCs, runs a few errands, and tries to look like nobody in particular.

**Play it at <https://blend-in-game.onrender.com>.** If nobody has been there for a while, it takes about a minute to wake up.

Friends join with a link, on a computer or a phone, up to 11 in a room. There is nothing to install and no account to make. You can also play alone against the computer, on either side.

Choose **Assassin** on the home screen for a third-person free-for-all on any of the same four maps. Blend in by doing errands with `E` or **Do it**, and earn points by goofing off with `G` or **Goof**. A goof gives nearby opponents a sound and a marker. Aim with the mouse or by dragging on the right, then click, press `Space`, or tap **Shoot**. Eliminations earn 100 points. Misses and NPC hits cost 25. Hitting an NPC also gives nearby rivals a clue to where you fired and delays your next shot by 3 seconds. Players respawn after 5 seconds with their errands and points intact, and the highest score when time runs out wins. Solo rounds add three computer rivals, and friends who join during a round spawn straight into the crowd.

| Undercover, in the crowd | The detective, from above |
|---|---|
| ![Street view of a town square full of people in the same orange coat and blue hat. One is marked "You", and the detective in a brown coat is walking past.](docs/undercover.jpg) | ![A museum seen from above without its roof. A guard stands on a floor vent next to somebody marked for tagging, and people behind walls show as grey figures.](docs/detective.jpg) |

## Play on your own computer

You need [Node.js](https://nodejs.org) 20.19 or newer (22 or 24 recommended).

```sh
npm install
npm run build
npm start
```

Open <http://localhost:3001> and create a room. To play by yourself, pick a side under *Play on your own*. A round with other people needs 3 players, or 2 with the computer as the detective: open the invite link in more windows. To allow 2 without it, start with `MIN_PLAYERS=2 npm start`.

Every tab is a separate player. Put the windows side by side instead of stacking tabs, because browsers pause tabs you can't see and that player will stand still.

People on the same Wi-Fi can join at `http://<your-computer's-IP>:3001`.

### Working on the code

```sh
npm run dev
```

This starts the game server on port 3001 and the page on <http://localhost:5173>, both reloading as you edit.

## Play with friends anywhere

### Tonight, from your computer

[Install cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) (on a Mac: `brew install cloudflared`), then with `npm start` running:

```sh
cloudflared tunnel --url http://localhost:3001
```

It prints a public `https://….trycloudflare.com` address. Open that address yourself, create a room there, and send the invite link. No account is needed. The game is online for as long as both commands keep running, and the address changes each time. Anyone who has the address can open the game.

### Permanently, on one free server (recommended)

The Node server also serves the page, so a single service is all you need. On [Render](https://render.com):

1. Push this folder to a GitHub repository.
2. In Render, choose **New → Blueprint** and pick the repository. `render.yaml` fills in everything.
3. When it finishes, open the `https://….onrender.com` address and share invite links from there.

To set it up by hand instead, create a **Web Service** with build command `npm ci --include=dev && npm run build`, start command `npm start`, and health check path `/healthz`.

Set `region` in `render.yaml` to the one closest to your group before the first deploy. After that, every push to GitHub updates the game, which ends any round in progress.

What to expect from the free plan:

- It goes to sleep after 15 minutes without traffic and takes about a minute to wake up.
- It includes 5 GB of outbound data a month. A round with 50 bots uses about 30 MB per player per hour, so that is roughly 170 player-hours. With 100 bots it is about 50 MB. Without a payment method on file, Render pauses the service when the allowance runs out. With one, it bills for the extra.

Any host that runs Node or Docker and allows WebSockets works the same way:

```sh
docker build -t blend-in .
docker run -p 3001:3001 blend-in
```

### Page and server on separate hosts

Use this if you want the page on a static host such as Cloudflare Pages, Netlify or Vercel. Those hosts can't run the game server itself.

| | Game server | Page |
|---|---|---|
| Host | Render, Fly.io, a VPS… | Any static host |
| Build | `npm ci --include=dev && npm run build:server` | `npm ci --include=dev && npm run build:client` |
| Run / publish | `npm start` | the folder `dist/client` |
| Environment | `CLIENT_ORIGIN=https://your-page.example` | `VITE_SERVER_URL=https://your-server.example` |

`VITE_SERVER_URL` is read while building, so rebuild the page after changing it. `CLIENT_ORIGIN` takes several addresses separated by commas.

### Settings

| Variable | Default | |
|---|---|---|
| `PORT` | `3001` | Port the server listens on. Most hosts set this for you. |
| `CLIENT_ORIGIN` | none | Where the page lives, if not on this server. |
| `MIN_PLAYERS` | `3` | Players needed for a real round. At least 2. |

Rooms live in memory. Restarting the server ends every game in progress. Run a single instance, because rooms are not shared between copies.

## How to play

| On a computer | Undercover | Detective |
|---|---|---|
| View | From behind your character. Move the mouse to look around. `Esc` gives you the cursor back, and a click or any game key returns to the game | From above, with the roofs off |
| Walk | `WASD` or arrow keys | `WASD` or arrow keys |
| Act | `E` to sit, order, feed ducks… | Click somebody to tag them, or `Space` for the marked one: whoever you point at, or else the nearest |
| Also | `Space` to goof off | `Q` to switch between people nearby, `E` to use a vent |
| Throw | `F` to pick somebody up. Then tap `F` to put them down, or hold it and let go to throw them where you’re looking | The same, towards the mouse |
| Run | Hold `Shift` | Hold `Shift` |
| Zoom | Mouse wheel, or `V` for first person | Mouse wheel |

| On a phone | Undercover | Detective |
|---|---|---|
| Look around | Drag anywhere on the right | You see it from above |
| Walk | Drag anywhere on the left | Drag anywhere on the left |
| Act | **Do it** | Tap a character to mark them, then **Tag** |
| Also | **Goof**. The ring around it fills up with giggles | **Next** to switch between people nearby, **Vent** on a vent |
| Throw | Tap somebody next to you, or **Lift**. Then hold **Throw** and let go. A tap puts them down | **Lift**, then the same |
| Run | Hold **Run**, and slide to look around meanwhile | Hold **Run** |
| Zoom | Pinch | Pinch |

Phones work upright or sideways. Sideways shows more of what is around you.

To get rid of the browser's bars on Android or an iPad, press the button with the four corners. On an iPhone, choose **Share → Add to Home Screen** and start the game from there. Invite links still open in the browser on an iPhone, so join with the room code instead.

Android phones also buzz when something happens to you. Swiping back during a round doesn't throw you out; press **Leave** for that.

- The detective starts blindfolded for 8 seconds while everyone gets into character.
- To tag somebody the detective has to be close, with no wall in between. A wrong guess costs one attempt, and that NPC is marked as cleared.
- With multiple detectives, the team's wrong-guess allowance is multiplied by 1.75 and rounded up, then split as evenly as possible. Each detective can tag while they have guesses of their own. If someone leaves, their unspent guesses go to the remaining detectives.
- Whoever gets caught is led to the map's jail, and friends can let them out again.
- **The detective wins** by holding everybody at the same time. **Undercover wins** if anyone is still free when time runs out, or when the detective has no guesses left.
- The next detective is whoever has done it least.

**Jail.** Every map has one.

- The detective has to walk you there. You trail along behind, and slip away if it takes longer than 25 seconds.
- A friend who is still free can let everybody out by pressing `E` at the door. NPCs peek in at that door too, so standing there proves nothing.
- If detectives spend 30 seconds within 15 metres of the door while somebody is inside, everyone is let out. Staying away winds the clock back down.

**Goofing off.** Undercover players can jump about and pull a face for points, more if the detective is close. The detective hears it and gets a marker where it happened, which stays for 7 seconds. The joker then has a couple of seconds of sprinting to get away and look ordinary again. NPCs never do this. Anyone who holds it in for about 45 seconds gets the giggles and does it anyway, for no points. Finishing an errand knocks the giggles bar down by half.

**Throwing people.** Undercover players and detectives can pick up whoever is next to them, carry them for up to 10 seconds, and throw them. The longer you wind up, the further they go: up to about 7 metres, and further from a balcony. Whoever is thrown lies there for a moment, gets up and carries on. It works on NPCs and on other players, but not on detectives or prisoners. Your arms need 2.5 seconds between two people, and you can’t run with somebody overhead.

NPCs never do this, so it tells everybody watching that you’re a person. Being thrown tells them nothing. It isn’t available in Assassin.

**Running.** Everybody has a sprint bar that lasts 3 seconds and refills in 12. Undercover players and their lookalike NPCs sprint at about 6.4 m/s. Detectives sprint at 4.9 m/s. NPCs break into a run now and then too, so running doesn't prove anything.

**Minimap.** Shows you and which way you are looking, the detectives, the vents and the jail. North is always up.

Undercover players also see their errands and, in green, each other. Detectives also see where somebody just goofed off.

**From above.** Detectives look down on the map, and whoever is behind a wall shows as a silhouette. They still can't tag through walls.

**Vents.** Every map has five grates in the floor. A detective standing on one points at another, presses `E`, and climbs out there about a second later. Then it takes 5 seconds before the next. There is no room for a prisoner. Everybody nearby hears both lids, and the second one rattles before the detective is out. The computer detective doesn't use them.

### Maps

The host picks the map in the lobby.

| Map | | Jail |
|---|---|---|
| **Town Square** | Shops, a fountain and a park | The bandstand, which has bars |
| **South Brunswick High** | An unofficial tribute, not connected with the school | Manny's Room |
| **Museum of Odd Art** | Nine rooms joined by arches, with the detective dressed as a guard | A glass display case. You're an exhibit now |
| **The Grand Gallery** | Two floors: a balcony around a sunken gallery, Renaissance Hall, a disco and washrooms upstairs, an entrance hall and security downstairs. Glass railings, low enough to throw people over | The holding cell in security |

### On your own

When nobody else is in your room, you can start a round by yourself. Points don't count.

- **Undercover.** You and two computer friends hide from a computer detective. If you get caught, they may come and let you out.
- **Detective.** You look for three computer players. They walk like NPCs, but run errands, goof off and free each other like people do.
- **Explore.** Nobody is after you, so it's a chance to learn the map.

The computer detective doesn't know who you are. It knows for sure when it sees somebody goof off within about 10 metres. Otherwise it gets the same marker as a person would, and has to guess who it was. It also notices people who stand around for more than 20 seconds or run without a break, because NPCs never do. Get out of its sight for a second, or mingle with a crowd, and it loses you. For a harder game, raise **Detectives** or **Wrong guesses**, or lower **Bots**.

With friends, switch on **Computer detective** in the lobby and everybody can hide together.

### Settings

The host can change all of this in the lobby, and everything beyond the basics can be switched off.

| Setting | Range | Makes it easier for the detective |
|---|---|---|
| Round length | 1–10 min | Longer |
| Bots | 10–100 | Fewer |
| Detectives | 1–4, each with a share of the team's guesses. At least one player always stays undercover | More |
| Computer detective | On or off. Shown once somebody has joined you | |
| Wrong guesses | 1–10 | More |
| Giggles after | 15–90 s, or never | Shorter |
| Errands calm giggles | On or off | Off |
| Sprinting | On or off | |
| Minimap | On or off | |
| Throwing people | On or off | |
| Jail camping limit | 15–60 s, or none | None |

| Points | |
|---|---|
| Undercover | 25 per errand, 50 for the full list, 100 for not being caught, 15 for goofing off (30 near the detective), 40 per friend let out of jail |
| Detective | 60 per catch, 100 for catching everyone, 10 per spare guess. With several detectives, catches are your own and the rest is shared |

**If someone drops out,** their character carries on by itself so nobody can tell. They get it back if they return within 30 seconds, and after that it stays on as a real NPC. If the detective is gone for 30 seconds, the round is called off with no points. Anyone who joins mid-round watches until the next one.

## How it works

```
shared/   Rules both sides agree on: maps, movement, collisions, NPC behaviour, message format
          maps/      one file per map: walls, furniture and places to do things
server/   round.ts   the rules of one round, no networking
          sleuth.ts  the computer detective, which only knows what it could see and hear
          room.ts    players, lobby, reconnects, and what each client may know
          app.ts     HTTP, Socket.IO and the 30 Hz loop
client/   net.ts     connection and state
          game/      three.js scenery for each map, characters, prediction, sound
          ui/        React screens
```

The server decides everything: positions, collisions, objectives, tags, the clock and scores. During a round, clients send only "this direction", "run", "interact", "goof off", "pick up or put down", "throw this hard", "tag this one" and "take this vent".

**What network traffic gives away.** Every client gets the same snapshot, in which a character is an id, an activity, a facing and a position, plus a height while in mid-air. A blindfolded detective gets one without the crowd. Ids are shuffled every round, and only you and the others undercover are told which character is yours. The detective's browser never gets that list. Goofing off and lifting people are giveaways on purpose. A detective who modified their browser could keep following that character by its id until the round ends.

**Why movement doesn't give you away.** NPCs steer the way players do. Each has an imaginary camera that it turns in sweeps, like somebody with a mouse, and holds one of the same eight key directions relative to it. Walking speed, sprint bar and the "interact" button, with its range and timing, are the same too. Where a player is looking is never sent to anybody.

**Why the camera stays indoors.** Undercover, it hangs on a stick behind your head that gets shorter when a wall is in the way, so nobody can peek into the next room. The detective's camera hangs high above the map instead, and the roofs come off for it. Neither is policed by the server, which sends everybody all positions.

Your own character moves immediately and is corrected if the server disagrees. Everyone else is drawn 130 ms in the past so they glide between updates.

**Adding a map** takes a layout in `shared/maps/` with a jail and at least five vents in it, an entry in `shared/maps/index.ts`, and a `Scenery` class in `client/game/` to draw it. A map can have more than one storey, as long as no floor lies above another: `raise` and `stairs` in `shared/maps/plan.ts` give parts of it a height, and everything else follows from that. Things too tall to see past are listed in `TALL` in `shared/map.ts`: cameras stop at them and detectives can't tag through them. The tests then check it by themselves: that everything is reachable, that no camera ends up inside a wall, that NPCs use all of it, that nobody gets stuck, that nobody gets out of the jail, and that every vent comes out in the open.

## Tests

```sh
npm test            # rules, simulation, and real WebSocket clients against a real server
npm run test:e2e    # plays the built game in Chrome, WebKit and on emulated phones (run `npm run build` first)
npm run typecheck
```

The browser test plays seven rooms at the same time, which is a lot for a small computer. To play only some of them, name them: `npm run test:e2e -- solo museum`. The rooms are `mixed`, `tabs`, `phones`, `school`, `museum`, `gallery` and `solo`. After those comes `sizes`, which checks that everything fits on small phones, phones on their side and tablets.

It needs Google Chrome and, once, `npx playwright install webkit`. Screenshots go to `test-results/`.

## Credits

All models, paintings, animations, music and sounds are original and generated in code. The typefaces are Bagel Fat One and Figtree, both under the SIL Open Font License.
