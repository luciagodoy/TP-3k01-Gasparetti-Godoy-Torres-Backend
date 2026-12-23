import {AmenityQuota} from '../entities';
import {amenityRepository} from '../repositories/amenity.repository';
import {amenityQuotaRepository} from '../repositories/amenity-quota.repository';
import {BadRequestError, NotFoundError} from '../shared/errors';
import {assertExists, integer, reference, Rules, validateChanges, validateNew} from '../shared/validation';
import {BaseService} from './base.service';

export interface AmenityQuotaInput {
  quantity: number;
  amenityId: number;
}

const RULES: Rules<AmenityQuotaInput> = {
  quantity: integer('la cantidad'),
  amenityId: reference('un servicio')
};

const assertAmenityExists = (id: number) => assertExists(amenityRepository.findById(id), 'amenityId', 'El servicio elegido no existe.');

class AmenityQuotaService extends BaseService<AmenityQuota> {
  protected readonly notFoundMessage = 'Cupo no encontrado';
  protected readonly deleteBlockedMessage = 'Es posible que existan consumos de reserva asociados a este cupo.';

  constructor(private readonly quotas = amenityQuotaRepository) {
    super(quotas);
  }

  list(amenityId?: number): Promise<AmenityQuota[]> {
    return this.quotas.findAllWithAmenity(amenityId);
  }

  async getWithAmenity(id: number): Promise<AmenityQuota> {
    const quota = await this.quotas.findByIdWithAmenity(id);
    if (!quota) throw new NotFoundError(this.notFoundMessage);
    return quota;
  }

  async create(input: AmenityQuotaInput): Promise<AmenityQuota> {
    const {quantity, amenityId} = validateNew(input, RULES);
    await assertAmenityExists(amenityId);
    return this.quotas.create({quantity, available: quantity, amenityId});
  }

  // Cambiar el total desplaza `available` en la misma cantidad, así las unidades ya
  // consumidas siguen consumidas. No puede bajar de lo que ya se consumió.
  async update(id: number, input: Partial<AmenityQuotaInput>): Promise<AmenityQuota> {
    const quota = await this.getById(id);
    const {quantity, amenityId} = validateChanges(input, RULES);
    if (amenityId !== undefined) await assertAmenityExists(amenityId);
    const changes: Partial<AmenityQuota> = {};

    if (quantity !== undefined) {
      const available = quota.available + (quantity - quota.quantity);
      if (available < 0 || available > quantity) {
        throw new BadRequestError('Cantidad inválida', 'No se puede reducir la cantidad por debajo de lo ya consumido.');
      }
      changes.quantity = quantity;
      changes.available = available;
    }
    if (amenityId !== undefined) changes.amenityId = amenityId;

    return this.quotas.update(quota, changes);
  }
}

export const amenityQuotaService = new AmenityQuotaService();
