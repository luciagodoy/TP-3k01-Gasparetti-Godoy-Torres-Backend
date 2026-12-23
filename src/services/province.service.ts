import {Province} from '../entities';
import {provinceRepository} from '../repositories/province.repository';
import {rejectDuplicate, Rules, text, validateChanges, validateNew} from '../shared/validation';
import {BaseService} from './base.service';

export interface ProvinceInput {
  name: string;
}

const RULES: Rules<ProvinceInput> = {name: text('el nombre de la provincia')};
const TAKEN = 'Ya existe una provincia con ese nombre.';

class ProvinceService extends BaseService<Province> {
  protected readonly notFoundMessage = 'Provincia no encontrada';
  protected readonly deleteBlockedMessage = 'Es posible que existan ciudades asociadas a esta provincia.';

  list(): Promise<Province[]> {
    return this.repository.findAll();
  }

  async create(input: ProvinceInput): Promise<Province> {
    return rejectDuplicate(this.repository.create(validateNew(input, RULES)), 'name', TAKEN);
  }

  async update(id: number, input: Partial<ProvinceInput>): Promise<Province> {
    const province = await this.getById(id);
    return rejectDuplicate(this.repository.update(province, validateChanges(input, RULES)), 'name', TAKEN);
  }
}

export const provinceService = new ProvinceService(provinceRepository);
