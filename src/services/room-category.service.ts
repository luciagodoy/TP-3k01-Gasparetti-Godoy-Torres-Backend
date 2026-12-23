import {RoomCategory} from '../entities';
import {roomCategoryRepository} from '../repositories/room-category.repository';
import {amount, integer, listOfTexts, optional, rejectDuplicate, Rules, text, validateChanges, validateNew} from '../shared/validation';
import {BaseService} from './base.service';

export interface RoomCategoryInput {
  name: string;
  description?: string | null;
  capacity: number;
  imageUrls?: string[];
  pricePerNight?: number;
}

const RULES: Rules<Required<RoomCategoryInput>> = {
  name: text('la denominación'),
  description: optional(text('la descripción', 2000), null),
  capacity: integer('la capacidad', {min: 1, max: 50}),
  imageUrls: optional(listOfTexts('las imágenes'), []),
  pricePerNight: optional(amount('el precio por noche'), 0)
};
const TAKEN = 'Ya existe una categoría con esa denominación.';

class RoomCategoryService extends BaseService<RoomCategory> {
  protected readonly notFoundMessage = 'Categoría no encontrada';
  protected readonly deleteBlockedMessage = 'Es posible que existan habitaciones o reglas de tarifa asociadas a esta categoría.';

  list(): Promise<RoomCategory[]> {
    return this.repository.findAll();
  }

  async create(input: RoomCategoryInput): Promise<RoomCategory> {
    return rejectDuplicate(this.repository.create(validateNew(input, RULES)), 'name', TAKEN);
  }

  async update(id: number, input: Partial<RoomCategoryInput>): Promise<RoomCategory> {
    const category = await this.getById(id);
    return rejectDuplicate(this.repository.update(category, validateChanges(input, RULES)), 'name', TAKEN);
  }
}

export const roomCategoryService = new RoomCategoryService(roomCategoryRepository);
