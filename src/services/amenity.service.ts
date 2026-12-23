import {Amenity} from '../entities';
import {amenityRepository} from '../repositories/amenity.repository';
import {optional, rejectDuplicate, Rules, text, validateChanges, validateNew} from '../shared/validation';
import {BaseService} from './base.service';

export interface AmenityInput {
  name: string;
  description?: string | null;
}

// La descripción es una columna TEXT: el límite es sólo para que el texto sea razonable.
const RULES: Rules<Required<AmenityInput>> = {
  name: text('el nombre del servicio'),
  description: optional(text('la descripción', 2000), null)
};
const TAKEN = 'Ya existe un servicio con ese nombre.';

class AmenityService extends BaseService<Amenity> {
  protected readonly notFoundMessage = 'Servicio no encontrado';
  protected readonly deleteBlockedMessage = 'Es posible que existan cupos o precios asociados a este servicio.';

  list(): Promise<Amenity[]> {
    return this.repository.findAll();
  }

  async create(input: AmenityInput): Promise<Amenity> {
    return rejectDuplicate(this.repository.create(validateNew(input, RULES)), 'name', TAKEN);
  }

  async update(id: number, input: Partial<AmenityInput>): Promise<Amenity> {
    const amenity = await this.getById(id);
    return rejectDuplicate(this.repository.update(amenity, validateChanges(input, RULES)), 'name', TAKEN);
  }
}

export const amenityService = new AmenityService(amenityRepository);
