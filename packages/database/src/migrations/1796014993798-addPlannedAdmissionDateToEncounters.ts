import { DataTypes, QueryInterface } from 'sequelize';

// Additive and nullable, so earlier releases are unaffected.
export async function up(query: QueryInterface): Promise<void> {
  await query.addColumn('encounters', 'planned_admission_date', {
    type: DataTypes.DATESTRING,
    allowNull: true,
  });
}

export async function down(query: QueryInterface): Promise<void> {
  // DESTRUCTIVE: any planned admission dates recorded on pre-admissions are lost
  await query.removeColumn('encounters', 'planned_admission_date');
}
