import { Op } from 'sequelize';
import { VISIBILITY_STATUSES } from '@tamanu/constants';
import { ModelExporter } from './ModelExporter';

export class DefaultDataExporter extends ModelExporter {
  async getData() {
    const modelName = this.dataType.charAt(0).toUpperCase() + this.dataType.slice(1);
    const model = this.models[modelName];
    // system-managed rows (e.g. pre-admission locations) are never exported
    const where = model.rawAttributes.visibilityStatus
      ? { visibilityStatus: { [Op.ne]: VISIBILITY_STATUSES.SYSTEM } }
      : {};
    const data = await model.findAll({ where });

    return data;
  }
}
