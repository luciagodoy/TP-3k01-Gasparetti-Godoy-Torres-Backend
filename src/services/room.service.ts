import {Transaction} from 'sequelize';
import {ReservationStatus, Room, RoomStatus} from '../entities';
import {reservationRepository} from '../repositories/reservation.repository';
import {roomRepository} from '../repositories/room.repository';
import {runInTransaction} from '../repositories/transaction';
import {BadRequestError, ConflictError, NotFoundError} from '../shared/errors';
import {pickDefined} from '../shared/http';
import {BaseService} from './base.service';

export interface RoomInput {
  number: number;
  floor: number;
  status?: RoomStatus;
  categoryId: number;
}

export interface RoomFilters {
  startDate?: string;
  endDate?: string;
  categoryId?: number;
  people?: number;
}

const EDITABLE_FIELDS = ['number', 'floor', 'status', 'categoryId'] as const;

const assertValidStatus = (status: unknown): void => {
  const valid: unknown[] = Object.values(RoomStatus);
  if (!valid.includes(status)) {
    throw new BadRequestError('Estado de habitación inválido', `El estado debe ser uno de: ${valid.join(', ')}.`);
  }
};

const occupiedWithoutStay = () =>
  new ConflictError('La habitación no tiene una estadía en curso', 'Pasa a ocupada al hacer el check-in de una reserva.');

class RoomService extends BaseService<Room> {
  protected readonly notFoundMessage = 'Habitación no encontrada';
  protected readonly deleteBlockedMessage = 'Es posible que existan reservas asociadas a esta habitación.';

  constructor(
    private readonly rooms = roomRepository,
    private readonly reservations = reservationRepository
  ) {
    super(rooms);
  }

  async search({startDate, endDate, categoryId, people}: RoomFilters): Promise<Room[]> {
    const byDates = Boolean(startDate && endDate);
    const excludeIds = byDates ? await this.reservations.findBookedRoomIds(startDate!, endDate!) : [];
    return this.rooms.search({categoryId, minCapacity: people, onlyAvailable: byDates, excludeIds});
  }

  async getWithCategory(id: number): Promise<Room> {
    const room = await this.rooms.findByIdWithCategory(id);
    if (!room) throw new NotFoundError(this.notFoundMessage);
    return room;
  }

  // Con una estadía en curso o reservas pendientes no se borra: la habitación quedaría
  // ocupada sin nadie que haga el check-out, o las reservas sin habitación.
  async remove(id: number): Promise<void> {
    await runInTransaction(async (transaction) => {
      const room = await this.rooms.findByIdForUpdate(id, {transaction});
      if (!room) throw new NotFoundError(this.notFoundMessage);

      const active = await this.reservations.findActiveByRoom(room.id, transaction);
      if (room.status === RoomStatus.OCCUPIED || active.length > 0) {
        const ids = active.map((reservation) => `#${reservation.id}`).join(', ');
        throw new ConflictError(
          'La habitación está ocupada o tiene reservas activas',
          ids
            ? `Reservas pendientes o en curso: ${ids}. Cancelalas o hacé el check-out antes de eliminarla.`
            : 'Está marcada como ocupada: hacé el check-out antes de eliminarla.'
        );
      }
      await this.rooms.delete(room, {transaction});
    });
  }

  async create(input: RoomInput): Promise<Room> {
    if (input.status) assertValidStatus(input.status);
    if (input.status === RoomStatus.OCCUPIED) throw occupiedWithoutStay();
    return this.rooms.create({
      number: input.number,
      floor: input.floor,
      status: input.status || RoomStatus.AVAILABLE,
      categoryId: input.categoryId
    });
  }

  async update(id: number, input: Partial<RoomInput>): Promise<Room> {
    if (input.status !== undefined) assertValidStatus(input.status);
    return runInTransaction(async (transaction) => {
      // Bloquea la habitación: un check-in o check-out simultáneo tiene que terminar antes.
      const room = await this.rooms.findByIdForUpdate(id, {transaction});
      if (!room) throw new NotFoundError(this.notFoundMessage);
      // Sólo si cambia: el formulario manda siempre el estado, aunque se edite otro campo.
      if (input.status !== undefined && input.status !== room.status) {
        await this.assertStatusMatchesStay(room, input.status, transaction);
      }
      return this.rooms.update(room, pickDefined(input, EDITABLE_FIELDS), {transaction});
    });
  }

  // "Ocupada" la ponen y la sacan el check-in y el check-out. A mano sólo se acepta lo que
  // coincide con la realidad, así todavía se puede corregir una habitación que quedó trabada.
  private async assertStatusMatchesStay(room: Room, status: RoomStatus, transaction: Transaction): Promise<void> {
    const active = await this.reservations.findActiveByRoom(room.id, transaction);
    const stay = active.find((reservation) => reservation.status === ReservationStatus.CHECKED_IN);
    if (stay && status !== RoomStatus.OCCUPIED) {
      throw new ConflictError(
        'La habitación tiene una estadía en curso',
        `Hacé el check-out de la reserva #${stay.id} antes de cambiarle el estado.`
      );
    }
    if (!stay && status === RoomStatus.OCCUPIED) throw occupiedWithoutStay();
  }
}

export const roomService = new RoomService();
