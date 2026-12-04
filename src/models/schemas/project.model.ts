import { DataTypes, Model, Sequelize } from 'sequelize';

/** A plan Tafaul markets; one page under /projects/<slug> on the site. */
class Project extends Model {
  declare id: number;
  declare slug: string;
  declare name: string;
  declare priced: boolean;
  declare createdAt: Date;
  declare updatedAt: Date;
}

const schema = (sequelize: Sequelize) => {
  return Project.init(
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      slug: {
        type: DataTypes.STRING(60),
        allowNull: false,
        comment: "The site's URL segment and cache tag (project:<slug>)",
      },
      name: { type: DataTypes.STRING(120), allowNull: false },
      priced: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment:
          'true = the site shows prices, so every available plot must have one',
      },
    },
    {
      sequelize,
      modelName: 'Project',
      tableName: 'projects',
      timestamps: true,
      indexes: [
        { name: 'projects_slug_unique', unique: true, fields: ['slug'] },
      ],
    },
  );
};

export default schema;
export { Project };
