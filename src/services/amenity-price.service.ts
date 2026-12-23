import {Transaction} from 'sequelize';
import {AmenityPrice} from '../entities';
import {amenityRepository} from '../repositories/amenity.repository';
import {amenityPriceRepository} from '../repositories/amenity-price.repository';
import {runInTransaction} from '../repositories/transaction';
import {BadRequestError, InvalidFieldsError, NotFoundError} from '../shared/errors';
import {today} from '../shared/dates';
import {alreadyTaken, amount, date, optional, reference, Rules, validateChanges, validateNew} from '../shared/validation';
import {BaseService} from './base.service';

export interface AmenityPriceInput {
  price: number;
  validFrom: string;
  validTo?: string | null;
  amenityId: number;
}

type AmenityPriceData = Required<AmenityPriceInput>;

const RULES: Rules<AmenityPriceData> = {
  price: amount('el precio'),
  validFrom: date('el inicio de vigencia'),
  validTo: optional(date('el fin de vigencia'), null),
  amenityId: reference('un servicio')
};

const invalidField = (field: keyof AmenityPriceData, message: string) => new InvalidFieldsError('Datos inválidos', {[field]: message}, 400, message);

class AmenityPriceService extends BaseService<AmenityPrice> {
  protected readonly notFoundMessage = 'Precio de servicio no encontrado';
  protected readonly deleteBlockedMessage = 'El precio tiene registros asociados.';

  constructor(private readonly prices = amenityPriceRepository) {
    super(prices);
  }


  async list(amenityId?: number, onlyCurrent = false): Promise<AmenityPrice[]> {
    if (onlyCurrent) {
      if (amenityId === undefined) {
        throw new BadRequestError('amenityId es requerido para consultar el precio vigente');
      }
      const current = await this.findCurrentPrice(amenityId);
      return current ? [current] : [];
    }
    return this.prices.findAllWithAmenity(amenityId);
  }

  findCurrentPrice(amenityId: number, date: string = today()): Promise<AmenityPrice | null> {
    return this.prices.findValidOn(amenityId, date);
  }

  async getWithAmenity(id: number): Promise<AmenityPrice> {
    const price = await this.prices.findByIdWithAmenity(id);
    if (!price) throw new NotFoundError(this.notFoundMessage);
    return price;
  }

  async create(input: AmenityPriceInput): Promise<AmenityPrice> {
    const data = validateNew(input, RULES);
    return runInTransaction(async (transaction) => {
      await this.lockAmenity(data.amenityId, transaction);
      await this.assertValid(data, undefined, transaction);
      return this.prices.create(data, {transaction});
    });
  }

  async update(id: number, input: Partial<AmenityPriceInput>): Promise<AmenityPrice> {
    const changes = validateChanges(input, RULES);
    const {amenityId: currentAmenityId} = await this.getById(id);
    return runInTransaction(async (transaction) => {
      // El bloqueo va antes que cualquier lectura: en MySQL la primera lectura de la transacción fija
      // lo que ve, y no aparecería un precio cargado mientras se esperaba el bloqueo.
      await this.lockAmenity(changes.amenityId ?? currentAmenityId, transaction);
      const price = await this.getById(id, {transaction});
      const {validFrom, validTo, amenityId} = price;
      await this.assertValid({validFrom, validTo, amenityId, ...changes}, id, transaction);
      return this.prices.update(price, changes, {transaction});
    });
  }

  // Dos altas o ediciones simultáneas del mismo servicio se hacen de a una.
  private async lockAmenity(id: number, transaction: Transaction): Promise<void> {
    const amenity = await amenityRepository.findById(id, {transaction, lock: transaction.LOCK.UPDATE});
    if (!amenity) throw invalidField('amenityId', 'El servicio elegido no existe.');
  }

  // Dos precios de un servicio se pueden superponer: vale el que empezó último, así un aumento
  // no obliga a cerrar el anterior. Con el mismo inicio, cuál se cobra quedaría librado al azar.
  private async assertValid(
    data: Pick<AmenityPriceData, 'validFrom' | 'validTo' | 'amenityId'>,
    excludeId: number | undefined,
    transaction: Transaction
  ): Promise<void> {
    if (data.validTo !== null && data.validTo < data.validFrom) {
      throw invalidField('validTo', 'El fin de vigencia no puede ser anterior al inicio.');
    }
    if (await this.prices.findStartingOn(data.amenityId, data.validFrom, excludeId, transaction)) {
      throw alreadyTaken({validFrom: 'El servicio ya tiene un precio que empieza ese día. Editá ese precio o elegí otra fecha.'});
    }
  }
}

export const amenityPriceService = new AmenityPriceService();
