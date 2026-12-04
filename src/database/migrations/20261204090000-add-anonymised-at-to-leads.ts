import { DataTypes, QueryInterface } from 'sequelize';

/**
 * leads.anonymisedAt: when an Admin anonymised the lead (PATCH
 * /leads/:id/anonymise). The lead keeps its status and assignment so the
 * figures stay right; its name becomes a placeholder and its mobile, broker
 * and plot text are cleared.
 *
 * `mobile` stays NOT NULL and an anonymised lead stores '' (the API shows
 * null). Making it nullable would need changeColumn, which on SQLite rebuilds
 * the table: it drops `leads`, and with foreign keys on that cascades into
 * lead_notes (deleted) and sales.leadId (nulled), and loses the indexes.
 *
 * Safe to re-run: the column is checked first. down() removes it on MySQL and
 * PostgreSQL; on SQLite it leaves the (nullable, unused) column in place for
 * the same reason, since removeColumn rebuilds the table too.
 */
const TABLE = 'leads';
const COLUMN = 'anonymisedAt';

export default {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    const columns = await queryInterface.describeTable(TABLE);
    if (!columns[COLUMN]) {
      await queryInterface.addColumn(TABLE, COLUMN, {
        type: DataTypes.DATE,
        allowNull: true,
        comment:
          'When the lead was anonymised (name replaced; mobile, broker, plot text and notes removed)',
      });
    }
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    if (queryInterface.sequelize.getDialect() === 'sqlite') return;
    const columns = await queryInterface.describeTable(TABLE);
    if (columns[COLUMN]) await queryInterface.removeColumn(TABLE, COLUMN);
  },
};
