import { DataTypes, Model, Sequelize } from 'sequelize';

/** A plot in a sale, with the plot's listed price when it was reserved. */
class SalePlot extends Model {
  declare id: number;
  declare saleId: number;
  declare plotId: number;
  declare listedPrice: number | string | null;
  declare createdAt: Date;
  declare updatedAt: Date;
}

const schema = (sequelize: Sequelize) => {
  return SalePlot.init(
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      saleId: { type: DataTypes.INTEGER, allowNull: false },
      plotId: { type: DataTypes.INTEGER, allowNull: false },
      listedPrice: {
        type: DataTypes.BIGINT,
        allowNull: true,
        comment: "The plot's price in halalas when it was reserved",
      },
    },
    {
      sequelize,
      modelName: 'SalePlot',
      tableName: 'sale_plots',
      timestamps: true,
      indexes: [
        {
          name: 'sale_plots_sale_plot_unique',
          unique: true,
          fields: ['saleId', 'plotId'],
        },
        { name: 'idx_sale_plots_plot', fields: ['plotId'] },
      ],
    },
  );
};

export default schema;
export { SalePlot };
