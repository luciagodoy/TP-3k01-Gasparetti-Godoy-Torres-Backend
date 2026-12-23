import {beforeEach, describe, expect, it} from 'vitest';
import request from 'supertest';
import app from '../../app';
import {
  Amenity,
  AmenityPrice,
  AmenityQuota,
  City,
  Guest,
  Province,
  Reservation,
  ReservationAmenity,
  ReservationStatus,
  Role,
  Room,
  RoomCategory,
  RoomStatus,
  User
} from '../../entities';

// Regresión: las claves foráneas sin onDelete quedaban en CASCADE (el valor por defecto de
// Sequelize cuando la columna no admite nulos), y borrar un registro se llevaba a los que
// dependían de él sin avisar.
describe('deleting a record that others depend on', () => {
  let token: string;

  beforeEach(async () => {
    await User.create({username: 'admin1', email: 'admin1@example.com', password: 'clave123', role: Role.ADMIN});
    const res = await request(app).post('/api/auth/login').send({username: 'admin1', password: 'clave123'});
    token = res.body.token;
  });

  const del = (path: string) => request(app).delete(path).set('Authorization', `Bearer ${token}`);

  const expectBlocked = async (path: string, dependents: RegExp) => {
    const res = await del(path);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('No se puede eliminar el registro');
    expect(res.body.message).toMatch(dependents);
  };

  const createCity = async () => {
    const province = await Province.create({name: 'Santa Fe'});
    const city = await City.create({name: 'Rosario', provinceId: province.id});
    return {province, city};
  };

  const createGuest = async (cityId: number) => {
    const user = await User.create({username: 'guest1', email: 'guest1@example.com', password: 'clave123', role: Role.GUEST});
    return Guest.create({phone: null, documentNumber: '30111222', cityId, country: 'Argentina', userId: user.id});
  };

  const createRoom = async () => {
    const category = await RoomCategory.create({name: 'Standard', capacity: 2, pricePerNight: 100});
    const room = await Room.create({number: 101, floor: 1, status: RoomStatus.AVAILABLE, categoryId: category.id});
    return {category, room};
  };

  it('keeps a province that has cities, and its cities', async () => {
    const {province, city} = await createCity();

    await expectBlocked(`/api/provinces/${province.id}`, /ciudades/);

    expect(await Province.findByPk(province.id)).not.toBeNull();
    expect(await City.findByPk(city.id)).not.toBeNull();
  });

  it('keeps a city that has guests, and its guests', async () => {
    const {city} = await createCity();
    const guest = await createGuest(city.id);

    await expectBlocked(`/api/cities/${city.id}`, /huéspedes/);

    expect(await City.findByPk(city.id)).not.toBeNull();
    expect(await Guest.findByPk(guest.id)).not.toBeNull();
  });

  it('keeps a room category that has rooms, and its rooms', async () => {
    const {category, room} = await createRoom();

    await expectBlocked(`/api/room-categories/${category.id}`, /habitaciones/);

    expect(await RoomCategory.findByPk(category.id)).not.toBeNull();
    expect(await Room.findByPk(room.id)).not.toBeNull();
  });

  it('keeps an amenity that has a quota', async () => {
    const amenity = await Amenity.create({name: 'Spa', description: null});
    const quota = await AmenityQuota.create({quantity: 10, available: 10, amenityId: amenity.id});

    await expectBlocked(`/api/amenities/${amenity.id}`, /cupos/);

    expect(await AmenityQuota.findByPk(quota.id)).not.toBeNull();
  });

  it('keeps an amenity that has a price', async () => {
    const amenity = await Amenity.create({name: 'Spa', description: null});
    const price = await AmenityPrice.create({price: 10, validFrom: '2026-01-01', validTo: null, amenityId: amenity.id});

    await expectBlocked(`/api/amenities/${amenity.id}`, /precios/);

    expect(await AmenityPrice.findByPk(price.id)).not.toBeNull();
  });

  it('keeps a quota that a stay has consumed, and the charge on the bill', async () => {
    const {city} = await createCity();
    const guest = await createGuest(city.id);
    const {room} = await createRoom();
    const reservation = await Reservation.create({
      startDate: '2026-11-02',
      endDate: '2026-11-05',
      status: ReservationStatus.CHECKED_IN,
      totalAmount: 300,
      guestId: guest.id,
      roomId: room.id
    });
    const amenity = await Amenity.create({name: 'Spa', description: null});
    const quota = await AmenityQuota.create({quantity: 10, available: 8, amenityId: amenity.id});
    const consumption = await ReservationAmenity.create({
      quantity: 2,
      unitPrice: 50,
      totalAmount: 300,
      reservationId: reservation.id,
      quotaId: quota.id
    });

    await expectBlocked(`/api/amenity-quotas/${quota.id}`, /consumos/);

    expect(await ReservationAmenity.findByPk(consumption.id)).not.toBeNull();
  });

  it('still deletes records that nothing depends on', async () => {
    const {province, city} = await createCity();
    const {category, room} = await createRoom();
    const amenity = await Amenity.create({name: 'Spa', description: null});
    const quota = await AmenityQuota.create({quantity: 10, available: 10, amenityId: amenity.id});

    // De los dependientes hacia arriba: cada borrado habilita el siguiente.
    for (const path of [
      `/api/cities/${city.id}`,
      `/api/provinces/${province.id}`,
      `/api/rooms/${room.id}`,
      `/api/room-categories/${category.id}`,
      `/api/amenity-quotas/${quota.id}`,
      `/api/amenities/${amenity.id}`
    ]) {
      expect((await del(path)).status, path).toBe(204);
    }
  });
});
