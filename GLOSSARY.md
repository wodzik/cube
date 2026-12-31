# Glossary

The domain language of act. Use these words in code, commits and reviews; the
Polish UI terms live in `src/i18n/pl.ts` (branch `i18n-pl`).

## Attempts and timing

- **Attempt** — one pass through the phases, of any mode. Persisted as a
  `SolveRecord` (solve), `AlgorithmAttempt` (drill, attack) or `TrainerAttempt`.
- **Mode** — what the attempt reducer runs: `solve` | `algorithm` | `attack`.
- **Phase** — where an attempt is: idle → setup → ready → inspecting → active →
  done (`types/session.ts` documents each).
- **Attempt state** — the reducer's `SessionState`. _Say_ attempt state; the
  type name predates the glossary.
- **Session** — a named group of solves with its config (method, starting stage,
  start / stop methods, inspection): `StoredSession`. _Only this_ is a session.
- **Cube connection** — the Bluetooth link to a smart cube (`SmartCubeSession`
  in cubecore). _Avoid_: session.
- **Solve** — a timed full-cube attempt in Solve mode.
- **Hand times** — the parts of a solve's time that are neither turning nor
  recognising: the **pickup** (timer started → first turn) and the **put-down**
  (last turn → timer stopped). Only with a timer worked by hand; not stages
  (no method has them), and not phases.
- **Inspection** — from the cube scrambled to the timer started, with a
  countdown or without; not part of the solve's time.
- **Starting stage** — where a session's attempts begin (`scratch`, or a manual
  setup to cross / F2L / OLL / PLL).

- **New best** — a solve that beats its session's best single, ao5 or ao12 so
  far (counting moves: the single), from the session's fifth solve on.

- **Backup** — your data and settings as one file: solves and their gyro
  tracks, sessions, algorithm and trainer progress, settings (not what a fresh
  browser rebuilds: the page you were on, list sizes). Restoring one replaces
  what it carries and leaves the rest; its solves and settings come in
  together, or not at all (gyro tracks that can't be read are left out).

## Puzzles

- **Puzzle** — the kind of cube: `3x3` or `2x2`. A session, a solve and an
  algorithm group are each of one puzzle; one without the field is a 3x3's.
- **Puzzle mode** — the puzzle the whole app is on: its menu, sessions,
  algorithm groups and cube views. Set by the header switch, or by the size of
  the smart cube that connects (ADR 15). _Avoid_: 2x2 section, 2x2 tab.
- **2x2 state** — a cube state whose corners are the cube. It has no centres:
  solved, or the same position, whichever way it is turned.
- **Line** (Analyze on a 2x2) — one way a method solves a scramble: a way to
  the **first side** in one colour and the best there is after it by the
  cases of the user's sets. Its length is its turns of faces as written,
  but a **meeting turn** is one turn; a first side that is of two colours
  at once, finished the same way, makes one line of both. The methods:
  Ortega, CLL, EG (a face, then CLL, EG-1 or EG-2 — or LEG-1's algorithm
  for an EG-1 position where it is shorter), TCLL, whose first side is a
  **twisted layer**, and LS, whose first side is a **short layer**.
- **Short layer** — a 2x2's layer but for one corner, which is out of its
  place, a corner of the other layer in it: LS's first step. Its colour is
  its other three corners'.
- **Twisted layer** — a 2x2's layer but for one corner, which is in its
  place turned a third either way: TCLL's first step. Its colour is its
  other three corners'.
- **Meeting turn** — the turn that ends one step of a line and the turn that
  begins the next, where they are of one face on the cube: one turn (none,
  where they undo each other — the turns behind them meet then in their
  turn), written with a bracket to each other — `R U (R'` then `R') U`.
- **Reported turns** — the turns a smart 2x2 says were made: R, U and F only.
  It reads them from the corner that never moves to it, so an L, a D or a B
  comes as R, U or F, and the turns after it as the cube then stands. An
  algorithm written with other turns is followed, and told from the case's
  others, by the turns it comes as; on the screen it stays as written, and so
  does a slip's way back. _Avoid_: translated moves, cube letters.
- **Hold hint** — the picture of a smart 2x2 as it is now, under a case that
  is on the screen only (Algorithms, Time Attack, Steps in Recognize, Versus
  cases): the cube held like the picture is the cube whose R, U and F the
  screen follows. A 3x3's centres say that; a 2x2 has none.
- **Ortega** — the 2x2 method in three steps: a face, **Ortega OLL** (orient
  the other face: 7 cases), **PBL** (permute both layers: 6 cases).
- **CLL** — 2x2 cases with the bottom layer solved: the top's corners oriented
  and permuted in one algorithm (40 cases).
- **EG-1**, **EG-2** — as CLL, with the bottom face made but its layer not
  solved: two neighbouring corners swapped (EG-1), or two opposite (EG-2).
- **LEG-1** — EG-1's cases with algorithms of their own: done with the
  layer's two corners that are right on the left, not at the back. A set
  beside EG-1, of the same positions: in a solve's steps (below) such a
  position is the EG-1 case, whichever algorithm it was done by (a LEG-1
  algorithm's turns are no detour there); a line of Analyze says LEG-1
  where it goes by its algorithm.
- **Ortega by angle** — Ortega's OLL and PBL cases as they are met: a case
  is a standard case seen from one side (an OLL from each side it looks
  another from; a PBL by where its layers' bars are — the top whole and
  the bottom to do among them, **Adj down** and **Opp down**), and its algorithms
  begin from exactly there — no turn of the whole cube, every face turned,
  a first turn of the top their own and costed. Two sets, found by search
  and ranked by execution cost; the standard set's cheapest way from that
  side is among them. To drill and to set up; no Recognition (a case is
  shown from a random side there) and no part of a solve's steps or of
  Analyze: those name the standard case.
- **TCLL** — as CLL, with one corner of the bottom layer twisted where it
  sits: the algorithm turns it right with the top. Two sets, by the way it
  is twisted: **TCLL+** and **TCLL−** (43 cases each). Its first step is a
  **twisted layer**, no side of one colour: Analyze goes by it, and a
  solve's steps (below) where the solve was such a line.
- **LS** (last slot) — 2x2 cases with three corners of the bottom layer in
  their places and the fourth on top, a corner of the top in its place: the
  algorithm puts it in with the top. Nine sets, **LS-1** to **LS-9** (54
  cases each), by how that corner and the one in its place are turned. With
  CLL and TCLL, every way a layer can be one corner short or whole. Its
  first step is a **short layer**: Analyze goes by it, and a solve's steps
  (below) where the solve was such a line.
- **Step of a 2x2 solve** — what a 2x2 solve is divided into, told from its
  moves with no method asked for: the **first side** (a face, or a whole
  layer), then **the rest** in one go — or **top one colour** and **corners
  home**. A step that begins from a position one of the 2x2's sets has an
  algorithm for has that **case** (the rest: CLL, EG-1, EG-2; top one colour:
  Ortega OLL; corners home: PBL). A last turn of the top is no step. A solve
  that was a line by TCLL or LS is read so instead: the first side a
  **twisted layer** or a **short layer**, the rest that set's case — only
  where the rest was one algorithm of the case, turn for turn, and it was
  looked at first (a pause clearly longer than between the solve's turns):
  such a layer alone comes up on the way to any first side. A 3x3's are
  **stages**, of its method. _Avoid_: 2x2 stage.
- **Ortega solve**, **One-look solve** — the two ways a 2x2 solve can have
  gone, by its steps: a side, the top one colour, the corners home; or a
  side and the rest in one go. Insights splits a 2x2's solves by them, as a
  3x3's by method.

## Scrambles and targets

- **Scramble** — the official random-state scramble from solved.
- **Path** — the moves from the cube's current state to the scramble's state;
  what the user actually turns.
- **Target** — the move sequence the reducer tracks progress against (a path or
  an algorithm).
- **Resync** — the cube's state changes other than by a move (Mark solved, the
  state reported after connecting); pages re-plan the target.

## Methods and stages

- **Method** — CFOP, Roux or LBL. Each has a **stage detector** (cubecore's
  MethodTracker).
- **Stage** — a step of a method (cross, F2L 1–4, OLL, PLL; FB, SB, CMLL, LSE…).
- **Stage boundary** — the move index where a stage completes, with an optional
  `detail` (the case, the cross colour…). Stored per method on the solve.
- **Solve stages** — every method's stage boundaries for a solve plus the
  detection versions they were computed with (`logic/solveStages.ts`). A stored
  solve's stages are **stale** when computed by an older detection.
- **Heal** — recomputing a stored solve's stale stages (on open, and in the
  background after start).
- **Fluency** — a score for the pauses between stages.
- **Reference solution** — the shortest known way through a stage from where it
  began: the case's shortest algorithm without M / S / E, or the solver's.
- **Step tag** — how a stage went against its reference solution (Clean,
  Brilliant, Detour) or in time (No pause, Stumble). A step's move count is
  coloured by it: green the shortest known, blue brilliant, yellow longer, red
  a detour. A step the next pair went in with (an XCross; two pairs at once) is
  brilliant up to 7 moves more than its reference for each such pair, and a
  detour only against its reference and what those pairs are worth (each 7, or
  the reference where that is more). A brilliant step is never a stumble: the
  time went into finding it — so no stumble is said while the solver is still
  looking for the step's reference. The count is of the
  moves as shown: an M is one. A last-layer
  step's pre-AUF is shown apart ("1 + 7 moves") and left out of the comparison;
  the moves that freed a pair's piece from another slot are shown apart too
  ("3 + 7 moves"), and compared with the rest.
- **Slice reading** — an M, S or E read from the two face turns a cube reports
  for it: opposite faces turned the same way within 60 ms. Needs no gyroscope;
  wide moves and regrips do.
- **Rotations** — whole-cube rotations read from the gyro during a solve; only
  y rotations (regrips) are counted.
- **Gyro smoothing** — how fast the shown 3D cube catches up with the gyro
  (a time constant); only the picture, not Rotations.
- **Gyro track** — the cube's orientation recorded through a solve, for its
  replay (the cube turning as it was held).

- **Stage split** — how a solve's time divides between its stages; the
  _average split_ is that over your latest full solves with one method
  (Insights). Hand times aren't part of it.
- **Goal split** — the time each stage should take. _Automatic_: 10% under your
  average, in the usual shares, and it moves with the average; _manual_: typed
  in for a stage, and it stays; typed in for the whole solve, it sets every
  stage's goal in proportion.
- **Balanced** — no stage takes much more than its share (over a manual goal:
  than its goal).
- **Scramble analysis** — the lines a scramble can be solved by with a method,
  one a cross colour (Roux: a block side), the shortest first. For CFOP the
  F2L goes by the _fewest moves_ (each pair the shortest way), by
  _algorithms_ (each pair its case's), or by _multislotting_ (the pairs two at
  a time, each two the shortest way together). By the fewest moves and by
  multislotting the last layer goes by the shortest algorithm of its case; by
  algorithms, by the one the analysis always uses.
- **Wider search** — after the first lines of a scramble analysis are shown:
  the shortest crosses (a few of them) and several ways through the pairs
  compared, the line as a whole the shortest — a shorter one takes the place
  of the one shown. _Search further_ (asked for): more of each, and from a
  plain cross crosses a move longer too.

## Algorithms

- **Group** — an algorithm set (OLL, PLL, ZBLL, a user's own). Built-in groups
  are read-only.
- **Subgroup** — a folder inside a group (a ZBLL pattern, an F2L slot).
- **Case** — a named position to recognise and solve; belongs to a group or
  subgroup.
- **Case setup** — the position a case is, as moves from a solved cube, for a
  step that doesn't end on a solved cube (EOLR ends with UL and UR's edges on
  the bottom); without one, a case is the position its algorithm undoes.
- **Case list** — the cases of a group, or of one of its subgroups; the same
  operations either way (`services/caseList.ts`).
- **Variant** — one algorithm for a case, as it's written, with a stable id,
  times and learning status (in F2L, OLL, PLL and CMLL the status goes for
  every variant with the same turns).
- **Default algorithm** — the variant a case is drilled and shown with; the
  user's choice, else the set's.
- **My algs** — of a case's algorithms, the ones the user has drilled, tried in
  the algorithm's window or added (in the case's window from Analyze: or done in
  solves), with the default: on top of the list, a line apart from the _Other
  algs_. _Avoid_: tested, favourites.
- **Turns** — what an algorithm does to the cube's faces, turn by turn, however
  it's written or held and with any AUF. Variants with the same turns are one
  algorithm, **also written as** each other. F2L: as the cube is held; one that
  starts with a rotation is another algorithm.
- **Used algorithm** — the one the user really does a case with: 4 of its last 5
  recognised uses, in solves and with _Set up on cube_. Offered as the default
  where it isn't. **Own way**: turns that are none of the case's algorithms; not
  a use of any. F2L: for each slot on its own.
- **Seen slot** — the F2L slot a pair goes into as the user sees it once any
  rotation before the pair is made; not its place on the cube.
- **Scramble grip** — how the cube is held through most of a scramble: really
  white on top and green in front, whatever the gyroscope says.
- **Mirror** — the algorithm that does in the slot beside or behind what
  another does in this one (for a case with another number). Offered to start
  with in a slot the user hasn't done the case in.
- **Execution cost** — how awkward an algorithm is to turn as it's written
  (its fingering, regrips, rotations), as a number: lower is easier. Says
  nothing of risk or practice. An AUF at either end of a last-layer algorithm
  isn't part of it, nor of a 2×2×2 set's (the same measure, not tuned for
  that cube). Shown beside an algorithm as "cost"; orders a
  case's algorithms under the default one, and never chooses the default.
  **Cost weights**: what each kind of turn adds to it, a flick being 1; the
  model's, or the user's own.
- **Easiest** — the algorithm of a case's set that does a solve's step at the
  lowest execution cost from where the step began: what the analysis offers to
  do instead. Not the reference solution, which is the shortest and is what
  the step's moves are held against. A pair's cost there includes the U turns
  and the rotation that lead to the algorithm; a last-layer one's has no AUF
  (nor a y in its place). Where the cost of the algorithm done is known (a 3x3's
  last layer; a 2x2's default one), offered only when it costs a tenth less
  or more: under that, two ways turn as easily. A pair's is offered when the
  step took more moves than the shortest.
- **Turning hand** — the hand the user turns with, right or left. Changes an
  algorithm's execution cost; never the algorithms themselves (a left-handed
  algorithm is the user's to choose — see Mirror for what that word means here).
- **Overlay** — the user's sparse data (times, status, selection, own variants,
  hidden cases) layered over the bundled case JSON.
- **Drill** — repeated execution of selected cases from a set-up position
  (Practice → Algorithms). The mechanics shared with Time Attack, the Academy
  and the variant try-out — arm a case, hold moves made before the next one is
  armed, complete each attempt once — are the **case drill**
  (`hooks/useCaseDrill.ts`).
- **Case setup** — a drill's case put on the cube itself first (_Set up on
  cube_): the moves to it from the cube's current state, then the attempt until
  the step is done on the cube, by any algorithm. Not a trainer's scramble,
  which leads to a random case. On a 2×2×2 (each of its sets) no hold is asked
  for — its cube has no centres and isn't felt being turned as a whole: the
  moves are done as it is held, and the step is done however it is held then
  (Ortega's OLL: two sides across from each other of one colour each; the
  others: solved).
- **Weak cases** — the cases of a list to practise today (its _Weakest_ filter):
  the ones due for review, then a few new ones, slowest against their goal.
  Drilled from memory: the name and the moves are hidden until asked for.
- **Goal** — the time a case is to be done in: the user's own best quarter's
  pace and recognition for its algorithm's length, plus a fifth. _Avoid_:
  target (the move sequence).
- **Rating** — a case's goal against its recent time, from solves and drills
  together; recognition and turning apart.
- **Pass** — a weak case's attempt within its goal, without a slip or the moves
  shown. Three in a row finish the case for the day; made with one
  algorithm, they make that algorithm Learned (the status is an algorithm's, not
  the case's).
- **Review** — a finished case coming back (after 1, 3, 7, 16, 35 days);
  **forgotten** at one, it starts over.
- **To learn** — the cases of a list the user doesn't do by an algorithm yet
  (its _To learn_ filter): gathered by themselves from solves — three detours
  (see Step tag) in a case's last five uses — or put there by hand. A detour
  there is the one the solve's analysis shows: the moves counted as made (an
  M is one). Drilled
  from memory like the weak cases, but against no goal: an attempt counts when
  the moves weren't asked for and nothing slipped. A case leaves after three
  such attempts in a row, after three uses in solves in a row without a
  detour, or by hand; only later detours bring it back. Not the Learning
  status, which is an algorithm's: a case drilled off the list makes its
  algorithm Learning if it wasn't started. A pair is on the list of the slot
  it was seen in (the front-right one when the hold isn't known). From CFOP
  solves on a 3×3×3, and from a 2×2×2's: there a detour is a case's step
  (one case a step, the one its analysis shows) of that many more turns than
  the case's default algorithm has.
- **Detour note** — the line under a solve's result for a detour on a case not
  on To learn yet, with the button that puts it there at once. Can be turned
  off; the list fills all the same.
- **Attack** — timing a run through a whole group in one go (Time Attack).

## Trainers

- **Trainer** — a skill trainer (cross, XCross, F2L slot, Roux blocks, CMLL,
  EOLine…) defined in `logic/trainerCatalog.ts`. Runs as _Scramble_ (turn the
  scramble on the cube) or _Recognize_ (case on screen only). The 2x2 has its
  own: **Face** and **Layer** (in a chosen colour or in any; made wherever on
  the cube they are made — a 2x2 has no centres) and **Solve** (the whole
  cube), each at an exact number of turns from done.
- **Level** — a trainer's optimal move-count target.
- **Ladder** — auto level-up after a window of optimal attempts.
- **Trainer case** — the case drawn for one trainer attempt: its state, the
  scramble to it, the level and frame (`logic/trainerSession.ts`).
- **Verdict** — the judgement of a trainer attempt: overhead over the optimum
  (optimal, over, or far over — so many more turns that it was another way
  altogether; later where the step is solved by a method, as F2L slots and a
  2x2 solve are), and which moves were wasted (didn't bring the step closer).
- **Pairs together** — an F2L case's pairs solved at once (multislotting), not
  one after another; the shortest way with R, U, L (and F) turns. Its
  counterpart is **pair by pair**: each pair by your algorithm for its case, in
  the order with the fewest turns (`logic/pairSolutions.ts`).

## Recognition

- **Recognition** — naming a last-layer case from a picture, nothing turned (the
  Recognition page). Not the trainers' _Recognize_, where the case is solved.
  Modes: _PLL_ (name the case among the selected ones), _AUF_ (the case is
  named: give its AUF), _OLL_ (name the case among the selected ones of its
  group). A name is asked among at least two. On a 2x2 a mode per algorithm
  set (Ortega OLL, Ortega PBL, CLL, EG-1, EG-2, LEG-1, TCLL+, TCLL−, LS-1 to LS-9): a case
  of any but the Ortega sets is named among the selected ones of its
  **shape** (the top's: Sune, Pi, L…).
- **AUF** — a turn of the top layer before a last-layer algorithm (pre-AUF) or
  after it. A case's AUF is the pre-AUF its default variant needs; any pre-AUF
  that solves the layer up to a final AUF counts.
- **2-side view** — a case seen from the front-right corner: the top and the
  two side faces.
- **Top pattern** — which top stickers show the top colour, up to a turn of the
  top layer. OLL cases sharing one are told apart by their side stickers.

## View

- **Frame / bottom colour** — the cube orientation used for colour neutrality.
- **Mask** — which stickers a view hides or dims (stickering).
- **Versus** — 2–4 smart cubes racing.
- **BLD** — blindfolded: letter pairs, setups, the swaps drill. On a 2x2:
  whole solves only, corners, the letters read in the hold the cube has when
  the memo starts.

## The app's screen

- **Header** — the app's top strip, the same everywhere: the name (to Speed
  Solve), the tabs, the cube and timer buttons, Settings.
- **Page bar** — under the header, a page's own strip, always in one order:
  its name, its main choice, its options on the right; under them the second
  choice (`PageBar`). _Avoid_: header.
- **Options** — the window on a page bar with what's set once and left. What
  changes from attempt to attempt stays on the bar.
- **Academy section** — Layer by layer, More advanced algs or Blindfolded: what
  lessons and guides are split into (`data/academySections.ts`). Each has the
  colour held down: white, or yellow for Blindfolded. Only Layer by
  layer is a path, read in order: a lesson a layer (first, second, last),
  each drill step saying which step of the first solve it's for.
- **First solve** — what a beginner has to get, counted and shown as a line of
  steps in a tab of its own beside the sections (baubles at Christmas), each with the
  algorithms it takes: seven **stages** — white cross, first layer,
  second layer, then the last layer's four looks, each with its one required
  algorithm and the rule that gets it there from every case
  (`data/academyPath.ts`). A stage is done on a random case on the screen, as
  a trainer's _Recognize_, or ticked off by hand without a smart cube: doing
  one algorithm from one case doesn't count. Kept in the browser, unlike
  Academy attempt times. A 2x2 has its own, of three stages — first layer,
  top one colour, corners home — each done on the user's own cube: the app
  looks at what a smart 2x2 has become, however it is held (ADR 15).
- **Edge view** — how an edge-orientation exercise (EO4A, EOLR, EOLine,
  EOCross) draws its edges: in their _own colours_ (of the last six edges
  only the U/D-colour sticker, or both), or _by orientation_ — green for an
  oriented edge, red for a misoriented one, never a mix of the two (but the
  edges a step places — EOLR's UL and UR, the EO line's, the EO cross's —
  are always whole and in their colours). Chosen
  under the cube; each exercise has its own until then (`logic/edgeView.ts`).
- **Case hold** — how the cube in the hands is held while a case is on the
  screen only: blocks down, as the case is pictured, though the M slices of the
  cases before have left its centres turned. A turn is the case's layer in the
  same place, and a gyroscope's picture starts blocks down too. Followed from
  case to case (Steps: EOLR, LSE in Recognize; Algorithms: _Centers_) until
  "My cube is held straight again". _Avoid_: cube orientation, resync.
- **Slip's way back** — the turns that undo a slip, as the holder makes them: in
  the letters of the hold, and with the algorithm's slices (R' L as its M).
- **Seasonal look** — Christmas, New Year or Easter decorations behind the page,
  by the date (Easter: Palm Sunday to Easter Monday, the Western date) or kept
  on in Settings (`logic/season.ts`, `seasonal/`). Not a theme: the theme is
  dark or light, and either can have one.
