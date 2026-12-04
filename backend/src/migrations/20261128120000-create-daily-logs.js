// One row per user per day: what they logged for their needs that day (sleep,
// water, meals, gym, vitamins). The needs bars and the avatar's mood are
// worked out from these logs in the browser and never stored, so a later
// history view can be built from the same rows.
export async function up(queryInterface, Sequelize) {
  await queryInterface.createTable('daily_logs', {
    id: {
      type: Sequelize.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    user_id: {
      type: Sequelize.INTEGER,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    date_key: {
      type: Sequelize.DATEONLY,
      allowNull: false,
    },
    data: {
      type: Sequelize.JSONB,
      allowNull: false,
      defaultValue: Sequelize.literal("'{}'::jsonb"),
    },
    created_at: {
      type: Sequelize.DATE,
      defaultValue: Sequelize.literal('NOW()'),
    },
    updated_at: {
      type: Sequelize.DATE,
      defaultValue: Sequelize.literal('NOW()'),
    },
  });
  await queryInterface.addIndex('daily_logs', ['user_id', 'date_key'], { unique: true });
}

export async function down(queryInterface) {
  await queryInterface.dropTable('daily_logs');
}
