import { DataTypes, Model, Sequelize } from 'sequelize';

class Block extends Model {
  declare id: number;
  declare projectId: number;
  declare no: number;
  declare wholeSale: boolean;
  /** Halalas. The whole block's value; only meaningful when wholeSale. */
  declare price: number | string | null;
  declare area: number | string | null;
  declare createdAt: Date;
  declare updatedAt: Date;
}

const schema = (sequelize: Sequelize) => {
  return Block.init(
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      projectId: { type: DataTypes.INTEGER, allowNull: false },
      no: {
        type: DataTypes.INTEGER,
        allowNull: false,
        comment: 'Block number on the plan',
      },
      wholeSale: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: 'Sold only as a whole: its plots are never sold one by one',
      },
      price: {
        type: DataTypes.BIGINT,
        allowNull: true,
        comment: 'Whole-block value in halalas (wholeSale blocks)',
      },
      area: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: true,
        comment: 'Square metres, where the plan states it',
      },
    },
    {
      sequelize,
      modelName: 'Block',
      tableName: 'blocks',
      timestamps: true,
      indexes: [
        {
          name: 'blocks_project_no_unique',
          unique: true,
          fields: ['projectId', 'no'],
        },
      ],
    },
  );
};

export default schema;
export { Block };
