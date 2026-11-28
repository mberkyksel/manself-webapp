import { DataTypes, Model } from 'sequelize';
import { sequelize } from '../config/database.js';

// What a user logged for their needs on one day (see daily-log.controller.js
// for the shape of `data`).
export class DailyLog extends Model {}

DailyLog.init(
  {
    dateKey: {
      type: DataTypes.DATEONLY,
      allowNull: false,
    },
    data: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: {},
    },
  },
  {
    sequelize,
    modelName: 'DailyLog',
    tableName: 'daily_logs',
    underscored: true,
  }
);
