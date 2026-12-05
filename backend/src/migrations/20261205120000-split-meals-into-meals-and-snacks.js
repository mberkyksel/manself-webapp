// Daily logs used to keep meals as a plain list of times, one per meal, with
// no limit that mattered. They are now breakfast, lunch and dinner (each once
// a day) plus a separate list of snacks. Existing logs are converted in time
// order: the first three meals of a day become breakfast, lunch and dinner,
// and any after that become snacks (at most ten, the new limit).
const MEALS = ['breakfast', 'lunch', 'dinner'];
const MAX_SNACKS = 10;

export async function up(queryInterface) {
  const [rows] = await queryInterface.sequelize.query(
    "SELECT id, data FROM daily_logs WHERE jsonb_typeof(data->'meals') = 'array'",
  );
  for (const { id, data } of rows) {
    const times = [...data.meals].sort((a, b) => a - b);
    const meals = Object.fromEntries(times.slice(0, MEALS.length).map((at, i) => [MEALS[i], at]));
    const snacks = times.slice(MEALS.length, MEALS.length + MAX_SNACKS);
    await queryInterface.sequelize.query('UPDATE daily_logs SET data = :data::jsonb WHERE id = :id', {
      replacements: { id, data: JSON.stringify({ ...data, meals, snacks }) },
    });
  }
}

// Back to one list of times: meals and snacks together.
export async function down(queryInterface) {
  const [rows] = await queryInterface.sequelize.query(
    "SELECT id, data FROM daily_logs WHERE jsonb_typeof(data->'meals') = 'object'",
  );
  for (const { id, data } of rows) {
    const { snacks = [], ...rest } = data;
    const meals = [...Object.values(data.meals), ...snacks].sort((a, b) => a - b);
    await queryInterface.sequelize.query('UPDATE daily_logs SET data = :data::jsonb WHERE id = :id', {
      replacements: { id, data: JSON.stringify({ ...rest, meals }) },
    });
  }
}
