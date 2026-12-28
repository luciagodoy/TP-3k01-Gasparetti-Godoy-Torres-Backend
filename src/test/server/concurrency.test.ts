import {beforeEach, describe, expect, it} from 'vitest';
import {
  Amenity,
  AmenityQuota,
  City,
  Guest,
  Province,
  Reservation,
  ReservationAmenity,
  Role,
  Room,
  RoomCategory,
  RoomStatus,
  User
} from '../../entities';
import {roomRepository} from '../../repositories/room.repository';
import {runInTransaction} from '../../repositories/transaction';
import {reservationAmenityService} from '../../services/reservation-amenity.service';
import {reservationService} from '../../services/reservation.service';
import {addDays, today} from '../../shared/dates';

const ROUNDS = 5;

const succeeded = (results: PromiseSettledResult<unknown>[]) => results.filter((result) => result.status === 'fulfilled').length;

describe('Simultaneous requests', () => {
  let guestId: number;
  let categoryId: number;
  const startDate = addDays(today(), 10);
  const endDate = addDays(today(), 12);

  beforeEach(async () => {
    const province = await Province.create({name: 'Santa Fe'});
    const city = await City.create({name: 'Rosario', provinceId: province.id});
    const user = await User.create({username: 'ana', email: 'ana@example.com', password: 'clave123', role: Role.GUEST});
    const guest = await Guest.create({phone: null, documentNumber: '30111222', cityId: city.id, country: 'Argentina', userId: user.id});
    const category = await RoomCategory.create({name: 'Standard', capacity: 2, pricePerNight: 100});
    guestId = guest.id;
    categoryId = category.id;
  });

  const createRoom = (number: number) => Room.create({number, floor: 1, status: RoomStatus.AVAILABLE, categoryId});

  it('a room is never booked twice for the same dates', async () => {
    for (let round = 1; round <= ROUNDS; round++) {
      const room = await createRoom(round);
      const book = () => reservationService.create({startDate, endDate, guestId, roomId: room.id});

      expect(succeeded(await Promise.allSettled([book(), book(), book()]))).toBe(1);
      expect(await Reservation.count({where: {roomId: room.id}})).toBe(1);
    }
  });

  it('a quota never goes below zero', async () => {
    const amenity = await Amenity.create({name: 'Spa', description: null});
    const room = await createRoom(1);
    const reservation = await reservationService.create({startDate, endDate, guestId, roomId: room.id});
    for (let round = 1; round <= ROUNDS; round++) {
      const quota = await AmenityQuota.create({quantity: 2, available: 2, amenityId: amenity.id});
      const use = () =>
        reservationAmenityService.createAsStaff({reservationId: reservation.id, quotaId: quota.id, quantity: 1, unitPrice: 10});

      expect(succeeded(await Promise.allSettled([use(), use(), use()]))).toBe(2);
      expect((await quota.reload()).available).toBe(0);
      expect(await ReservationAmenity.count({where: {quotaId: quota.id}})).toBe(2);
    }
  });

  // De esto dependen los controles que bloquean una fila y después leen sin bloquear.
  it('a read made after waiting for a lock sees what the other request saved', async () => {
    const room = await createRoom(1);
    let markLocked!: () => void;
    const isLocked = new Promise<void>((resolve) => {
      markLocked = resolve;
    });

    const first = runInTransaction(async (transaction) => {
      await roomRepository.findByIdForUpdate(room.id, {transaction});
      markLocked();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await Amenity.create({name: 'Spa', description: null}, {transaction});
    });
    await isLocked;
    const second = runInTransaction(async (transaction) => {
      const before = await Amenity.count({transaction});
      await roomRepository.findByIdForUpdate(room.id, {transaction});
      return [before, await Amenity.count({transaction})];
    });

    await first;
    expect(await second).toEqual([0, 1]);
  });

  it('usernames are the same regardless of case', async () => {
    await expect(User.create({username: 'ANA', email: 'otra@example.com', password: 'clave123'})).rejects.toThrow();
  });
});
