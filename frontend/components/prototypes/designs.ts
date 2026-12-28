/** What can be pressed or typed in on the page as it is, with one test open: all but the tests and the sections. */
export const CONTROLS_NOW = 31;

/** The prototypes of the Tests page: what each one is, and what it gives up. `controls` is counted as above. */
export const DESIGNS = [
  {
    id: "tidied",
    name: "Tidied",
    controls: "26",
    idea: "The same page, with what repeats taken out.",
    how: "The site's own bars, strip, boxes and colours, from the same parts. Its strip at the foot goes to the page as it is today and back.",
    best: "anyone who knows the page already: nothing has to be learnt again",
    cost: "the script stays on the right, and the strip still names tests T1 to T6",
  },
  {
    id: "ledger",
    name: "Ledger",
    controls: "19",
    idea: "The set is a table. A test opens inside its own row.",
    how: "No strip and no bar for the open test: its row is the title. Ticking rows turns the table's head into run, download and delete.",
    best: "comparing tests: size and time stand in columns that sort",
    cost: "the script gets under half the width, and rows move as one opens",
  },
  {
    id: "pipeline",
    name: "Pipeline",
    controls: "14",
    idea: "Script, input, answer, verdict: one line, left to right.",
    how: "A run travels along the line. There is no typed or script switch: the script's column is open or it is not.",
    best: "writing scripts, and seeing where a test went wrong",
    cost: "needs a wide window; on a phone the three stack",
  },
  {
    id: "sentence",
    name: "Sentence",
    controls: "17",
    idea: "The settings are a sentence, and its words are the controls.",
    how: "Five groups of buttons become one paragraph that also says how the last run went. The contents sit in the margin, as in a book.",
    best: "someone who has never set a problem",
    cost: "slowest for changing the same setting on many tests",
  },
  {
    id: "focus",
    name: "Focus",
    controls: "12",
    idea: "One bar, one file, the whole window.",
    how: "Where you are is a path with a list at each step. Everything rare is found by name with one key.",
    best: "long scripts, and people who live on the keyboard",
    cost: "script and output are not seen side by side",
  },
  {
    id: "wall",
    name: "Wall",
    controls: "5 on the wall, 12 on a sheet",
    idea: "The set and a test are never on the screen together.",
    how: "Every test is a card with its real input and answer in small. What needs work comes first. One opens as a sheet over the wall.",
    best: "looking over a whole set, and finding one by what is in it",
    cost: "a step more to go from one test to another far off",
  },
] as const;

export type DesignId = (typeof DESIGNS)[number]["id"];

/** What is wrong with the page as it is, what the five other shapes do about it, and what the tidied page does. */
export const GAPS: { gap: string; now: string; fix: string; tidied: string }[] = [
  { gap: "Bars on bars", now: "Project, section, test and field each have a bar, and each file a heading of its own. The first line of a test starts about 40% of the way down the window.", fix: "Two levels at most.", tidied: "A file's two headings are one line, and the script's controls are on that line too." },
  { gap: "“Test” on repeat", now: "“Tests”, “All tests · 7” and “Test 1” within a few lines, beside T1 to T6.", fix: "The section is named once. A test is its number.", tidied: "The list says “all · 7” and the open test is “T3”, as on its square." },
  { gap: "No main button", now: "Seven things are filled at once: Edit, T1, Run all, Script, From solution, C++20 and Run.", fix: "Only running is filled. What is chosen is underlined.", tidied: "Run is the one filled button in the section. A chosen option stays filled, as everywhere on the site." },
  { gap: "Two runs", now: "“Run all” stands right over “Run” and looks the same.", fix: "Run all is quiet, and stands with the set.", tidied: "Run all is an outline. Run is always at the end of the test's bar." },
  { gap: "One result, five times", now: "7 of 7 passed, a tick and a green edge on each square, AC, and a box under the output.", fix: "Once for the set, once for the test.", tidied: "The box under a right answer goes. It is there when it has something to add." },
  { gap: "Green means two things", now: "On the sections it is “ready to publish”; a few pixels away, on the tests, it is “correct”.", fix: "Only results are green. A section that needs work has a dot.", tidied: "A section that is ready has a grey tick." },
  { gap: "Script ×4, typed ×3", now: "+ Script, Script, printed by the script, help with scripts; + Typed, Typed, Typed.", fix: "Asked once, where the input is.", tidied: "One “+ add”. Typed or script is chosen over the input, and nowhere else." },
  { gap: "Nameless tests", now: "T1 to T6 look alike. What one covers, its size and its time show only once it is open.", fix: "Each is known by its script's first comment, or by how its input begins.", tidied: "The open test's bar has its script's first comment. The strip is as it was." },
  { gap: "Backwards", now: "The script is on the right and what it prints is on the left.", fix: "The script comes first.", tidied: "Left as it is." },
  { gap: "Nameless sections", now: "Folded, the rail is a column of bare numbers.", fix: "Sections are always words.", tidied: "Left as it is: unfolded, they have their names." },
  { gap: "Hidden reasons", now: "“Sample” and “Publish edits” are greyed out, and say why only on hover.", fix: "Publish shows when there is something to publish. Sample says why it cannot.", tidied: "Publish shows when there is something to publish. Sample is as it was." },
  { gap: "Cut in half", now: "A long file ends through the middle of a line of digits.", fix: "It fades out, and says how much there is.", tidied: "It ends between two lines." },
];
