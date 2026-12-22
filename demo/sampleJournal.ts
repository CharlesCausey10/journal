import { journal } from '../src/renderer/desktop';

// Made-up entries, newest first. Index 0 is today, 1 is yesterday, and so on.
const days = [
  {
    notes: `## A slow, good morning

Walked the long way round the lake before breakfast. The path was **completely empty**, and the ice near the boathouse was humming.

Finally fixed the wobbly kitchen shelf. It only needed *one* longer screw, after three months of pretending not to notice.

> Small repairs count as progress.

- Soup recipe worked better with roasted garlic
- Call Priya back about the hiking trip`,
    tasks: `- [x] Water the plants
- [x] Fix the kitchen shelf
- [ ] Book train tickets
- [ ] Return library books
- [ ] Stretch for ten minutes`,
    tomorrow: `Start with the train tickets, prices go up at noon.

Bring the blue notebook.`,
  },
  {
    notes: `## Rain all day

Stayed in and read by the window. Made soup from whatever was left in the fridge, and it was *nearly* great. Garlic next time.

The kitchen shelf is still wobbling. I measured the screws, so there are no excuses left.`,
    tasks: `- [x] Measure the shelf screws
- [x] Send Priya the trail map
- [ ] Book train tickets`,
    tomorrow: `Take the lake path if it stays dry.

The longer screws are in the *green* tin.`,
  },
  {
    notes: `Ran the river loop with Sam and only stopped once. Coffee afterwards took longer than the run.

**Idea:** a birdhouse for the balcony, made from the leftover shelf wood.`,
    tasks: `- [x] Evening run
- [x] Draw a plan for the birdhouse
- [x] Reply to the book club`,
    tomorrow: 'Look for the shelf screws. Try the soup recipe.',
  },
  {
    notes: `## Book club

Everyone disagreed about the ending, which made it the best one yet. Next month is my turn to choose.`,
    tasks: `- [x] Finish the last chapter
- [x] Bring snacks
- [ ] Water the plants`,
    tomorrow: 'Run with Sam at six. Charge the headlamp.',
  },
];

function dateFor(daysAgo: number) {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Fills a new journal through the same calls the app makes. Past days are
 * read-only, so the database's clock moves back while each one is written.
 */
export async function addSampleJournal(clock: { daysAgo: number }) {
  const today = dateFor(0);
  const { blocks, entries, layout } = journal;
  const starting = await blocks.list();
  const notes = starting.find(({ placement }) => placement === 'center')!.id;
  const tasks = starting.find(({ placement }) => placement === 'right')!.id;
  const add = async (...section: Parameters<typeof blocks.add>) =>
    (await blocks.add(...section)).id;
  const tomorrow = await add('For tomorrow', 'center', 'daily');
  const yesterday = await add('From yesterday', 'left', 'daily');
  const week = await add('This week', 'right', 'weekly');
  const books = await add('Reading list', 'left', 'never');

  await blocks.updateSettings(
    yesterday,
    { previousEntryBlockId: tomorrow },
    today,
  );
  for (const id of [notes, tasks, tomorrow, yesterday, week, books]) {
    await blocks.updateSettings(id, { fontSizePx: 19 }, today);
  }
  await layout.setSize('left', 270);
  await layout.setSize('right', 300);
  await layout.setSize('center', 2.9, notes);
  await layout.setSize('center', 1, tomorrow);

  async function write(daysAgo: number, blockId: number, content: string) {
    clock.daysAgo = daysAgo;
    try {
      await entries.save({ blockId, entryDate: dateFor(daysAgo), content });
    } finally {
      clock.daysAgo = 0;
    }
  }
  for (const [daysAgo, day] of Array.from(days.entries()).reverse()) {
    await write(daysAgo, notes, day.notes);
    await write(daysAgo, tasks, day.tasks);
    await write(daysAgo, tomorrow, day.tomorrow);
  }
  // Written on the first day it covers, so every day that shares it shows it.
  const sinceMonday = (new Date().getDay() + 6) % 7;
  await write(
    sinceMonday,
    week,
    `- [x] Two evening runs
- [ ] Finish the birdhouse
- [ ] Cook something new`,
  );
  await write(
    days.length - 1,
    books,
    `- The Left Hand of Darkness
- A Field Guide to Getting Lost
- Piranesi`,
  );
}
