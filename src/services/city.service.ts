import {City} from '../entities';
import {cityRepository} from '../repositories/city.repository';
import {provinceRepository} from '../repositories/province.repository';
import {NotFoundError} from '../shared/errors';
import {assertExists, reference, rejectDuplicate, Rules, text, validateChanges, validateNew} from '../shared/validation';
import {BaseService} from './base.service';

export interface CityInput {
  name: string;
  provinceId: number;
}

const RULES: Rules<CityInput> = {
  name: text('el nombre de la ciudad'),
  provinceId: reference('una provincia')
};
const TAKEN = 'Esa provincia ya tiene una ciudad con ese nombre.';

const assertProvinceExists = (id: number) => assertExists(provinceRepository.findById(id), 'provinceId', 'La provincia elegida no existe.');

class CityService extends BaseService<City> {
  protected readonly notFoundMessage = 'Ciudad no encontrada';
  protected readonly deleteBlockedMessage = 'Es posible que existan huéspedes asociados a esta ciudad.';

  constructor(private readonly cities = cityRepository) {
    super(cities);
  }

  // La lista completa son ~3900 filas, así que el frontend pide una provincia por vez.
  list(provinceId?: number): Promise<City[]> {
    return this.cities.findAllWithProvince(provinceId);
  }

  async getWithProvince(id: number): Promise<City> {
    const city = await this.cities.findByIdWithProvince(id);
    if (!city) throw new NotFoundError(this.notFoundMessage);
    return city;
  }

  async create(input: CityInput): Promise<City> {
    const data = validateNew(input, RULES);
    await assertProvinceExists(data.provinceId);
    return rejectDuplicate(this.cities.create(data), 'name', TAKEN);
  }

  async update(id: number, input: Partial<CityInput>): Promise<City> {
    const city = await this.getById(id);
    const changes = validateChanges(input, RULES);
    if (changes.provinceId !== undefined) await assertProvinceExists(changes.provinceId);
    return rejectDuplicate(this.cities.update(city, changes), 'name', TAKEN);
  }
}

export const cityService = new CityService();
