import {beforeEach, describe, expect, it} from 'vitest';
import request from 'supertest';
import app from '../../app';
import {
  Amenity,
  AmenityPrice,
  AmenityQuota,
  City,
  Employee,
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

describe('Input validation', () => {
  let token: string;
  let ids: Record<'amenity' | 'category' | 'province' | 'city' | 'guest' | 'quota' | 'reservation', number>;

  beforeEach(async () => {
    await User.create({username: 'admin1', email: 'admin1@example.com', password: 'clave123', role: Role.ADMIN});
    const res = await request(app).post('/api/auth/login').send({username: 'admin1', password: 'clave123'});
    token = res.body.token;

    await Employee.create({firstName: 'Luz', lastName: 'Gil', email: 'luz@hotel.com', phone: null, position: 'Limpieza'});
    const amenity = await Amenity.create({name: 'Spa', description: null});
    const quota = await AmenityQuota.create({quantity: 10, available: 10, amenityId: amenity.id});
    const category = await RoomCategory.create({name: 'Standard', capacity: 2, pricePerNight: 100});
    const room = await Room.create({number: 101, floor: 1, status: RoomStatus.AVAILABLE, categoryId: category.id});
    const province = await Province.create({name: 'Santa Fe'});
    const city = await City.create({name: 'Rosario', provinceId: province.id});
    // Una cuenta anterior a las reglas actuales: usuario con espacios y documento corto.
    const user = await User.create({username: 'ana vieja', email: 'Ana@Example.com', password: 'clave123', role: Role.GUEST});
    const guest = await Guest.create({phone: null, documentNumber: '123', cityId: city.id, country: 'Argentina', userId: user.id});
    const reservation = await Reservation.create({
      startDate: '2027-03-01',
      endDate: '2027-03-03',
      status: ReservationStatus.PENDING,
      totalAmount: 200,
      guestId: guest.id,
      roomId: room.id
    });
    ids = {
      amenity: amenity.id,
      category: category.id,
      province: province.id,
      city: city.id,
      guest: guest.id,
      quota: quota.id,
      reservation: reservation.id
    };
  });

  const send = (method: 'post' | 'put', path: string, body?: object) =>
    request(app)[method](`/api${path}`).set('Authorization', `Bearer ${token}`).send(body);

  // Cuerpo válido de cada recurso. Los ids se resuelven en el momento porque cambian en cada test.
  const valid: Record<string, () => Record<string, unknown>> = {
    '/amenity-prices': () => ({price: 10, validFrom: '2026-01-01', validTo: '2026-06-30', amenityId: ids.amenity}),
    '/amenity-quotas': () => ({quantity: 5, amenityId: ids.amenity}),
    '/amenities': () => ({name: 'Desayuno', description: 'De 7 a 10'}),
    '/room-categories': () => ({name: 'Suite', description: null, capacity: 3, pricePerNight: 200, imageUrls: ['https://example.com/a.jpg']}),
    '/rooms': () => ({number: 102, floor: 1, categoryId: ids.category, status: 'disponible'}),
    '/provinces': () => ({name: 'Córdoba'}),
    '/cities': () => ({name: 'Funes', provinceId: ids.province}),
    '/employees': () => ({firstName: 'Ana', lastName: 'Paz', email: 'ana@hotel.com', phone: '341 555-1234', position: 'Recepción', status: 'activo'}),
    '/users': () => ({username: 'nueva', email: 'nueva@example.com', password: 'clave123', role: Role.EMPLOYEE}),
    '/reservation-amenities': () => ({reservationId: ids.reservation, quotaId: ids.quota, quantity: 1, unitPrice: 50})
  };

  it.each(Object.keys(valid))('accepts valid data in %s', async (path) => {
    const res = await send('post', path, valid[path]!());
    expect(res.body.fields).toBeUndefined();
    expect(res.status).toBe(201);
  });

  it.each<[string, string, unknown]>([
    ['/amenity-prices', 'price', -5],
    ['/amenity-prices', 'price', 'abc'],
    ['/amenity-prices', 'price', null],
    ['/amenity-prices', 'price', 1e12],
    ['/amenity-prices', 'validFrom', '31/12/2026'],
    ['/amenity-prices', 'validFrom', '2026-02-30'],
    ['/amenity-prices', 'validTo', '2025-01-01'],
    ['/amenity-prices', 'amenityId', undefined],
    ['/amenity-prices', 'amenityId', 9999],
    ['/amenity-quotas', 'quantity', -1],
    ['/amenity-quotas', 'quantity', 1.5],
    ['/amenity-quotas', 'amenityId', 9999],
    ['/amenities', 'name', '   '],
    ['/room-categories', 'name', undefined],
    ['/room-categories', 'name', 'x'.repeat(256)],
    ['/room-categories', 'capacity', 0],
    ['/room-categories', 'pricePerNight', -100],
    ['/room-categories', 'imageUrls', 'https://example.com/a.jpg'],
    ['/rooms', 'number', 'abc'],
    ['/rooms', 'floor', undefined],
    ['/rooms', 'categoryId', 9999],
    ['/provinces', 'name', ''],
    ['/provinces', 'name', {a: 1}],
    ['/cities', 'name', ''],
    ['/cities', 'provinceId', 9999],
    ['/employees', 'firstName', ''],
    ['/employees', 'email', 'nope'],
    ['/employees', 'phone', 'llamar a la tarde'],
    ['/employees', 'status', 'de licencia'],
    ['/users', 'username', 'a b'],
    ['/users', 'email', 'nope'],
    ['/users', 'email', `${'x'.repeat(250)}@example.com`],
    ['/users', 'password', 'x'],
    ['/users', 'role', 'superadmin'],
    ['/reservation-amenities', 'quantity', 0],
    ['/reservation-amenities', 'quantity', 1.5],
    ['/reservation-amenities', 'unitPrice', -10]
  ])('POST %s answers 400 naming the field when %s is %j', async (path, field, value) => {
    const res = await send('post', path, {...valid[path]!(), [field]: value});

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields)).toEqual([field]);
    // Los formularios que no marcan cada campo muestran `message`: tiene que decir qué está mal.
    expect(res.body.message).toContain(res.body.fields[field]);
  });

  it('reports every invalid field at once', async () => {
    const res = await send('post', '/room-categories', {name: '', capacity: 0, pricePerNight: -1});

    expect(Object.keys(res.body.fields).sort()).toEqual(['capacity', 'name', 'pricePerNight']);
  });

  it('answers 400, not 500, when there is no body', async () => {
    for (const path of Object.keys(valid)) {
      expect((await send('post', path)).status, path).toBe(400);
    }
  });

  it.each<[string, string, unknown]>([
    ['/provinces', 'name', 'Santa Fe'],
    ['/amenities', 'name', 'Spa'],
    ['/employees', 'email', 'luz@hotel.com'],
    ['/cities', 'name', 'Rosario'],
    ['/room-categories', 'name', 'Standard'],
    ['/rooms', 'number', 101],
    ['/users', 'username', 'admin1'],
    ['/users', 'email', 'ADMIN1@example.com']
  ])('POST %s answers 409 naming the field when %s is already taken', async (path, field, value) => {
    const res = await send('post', path, {...valid[path]!(), [field]: value});

    expect(res.status).toBe(409);
    expect(Object.keys(res.body.fields)).toEqual([field]);
  });

  it('takes numbers sent as text and trims names', async () => {
    const category = await send('post', '/room-categories', {name: '  Suite  ', capacity: '3', pricePerNight: '200.50'});
    expect(category.body).toMatchObject({name: 'Suite', capacity: 3, pricePerNight: 200.5});
  });

  describe('updates', () => {
    it('validates only what is sent and leaves the rest untouched', async () => {
      const bad = await send('put', `/room-categories/${ids.category}`, {capacity: 0});
      expect(bad.status).toBe(400);
      expect(Object.keys(bad.body.fields)).toEqual(['capacity']);

      const good = await send('put', `/room-categories/${ids.category}`, {capacity: 4});
      expect(good.body).toMatchObject({name: 'Standard', capacity: 4, pricePerNight: 100});
    });

    it('compares the end of a price with the stored start', async () => {
      const price = await AmenityPrice.create({price: 10, validFrom: '2026-06-01', validTo: null, amenityId: ids.amenity});

      expect((await send('put', `/amenity-prices/${price.id}`, {validTo: '2026-05-01'})).status).toBe(400);
      expect((await send('put', `/amenity-prices/${price.id}`, {validTo: '2026-06-01'})).status).toBe(200);
      expect((await send('put', `/amenity-prices/${price.id}`, {validTo: null})).body.validTo).toBeNull();
    });

    it('rejects a negative price on a consumption', async () => {
      const consumption = await ReservationAmenity.create({
        quantity: 1,
        unitPrice: 50,
        totalAmount: 100,
        reservationId: ids.reservation,
        quotaId: ids.quota
      });

      const res = await send('put', `/reservation-amenities/${consumption.id}`, {unitPrice: -1});

      expect(res.status).toBe(400);
      expect(Number((await consumption.reload()).totalAmount)).toBe(100);
    });

    // Los formularios reenvían todos los campos: si no cambiaron, no se les exigen reglas nuevas.
    it('an older account can be edited without fixing what was not touched', async () => {
      const guest = (await Guest.findByPk(ids.guest))!;
      const user = (await User.findByPk(guest.userId))!;

      const role = await send('put', `/users/${user.id}`, {username: user.username, email: user.email, role: Role.EMPLOYEE});
      expect(role.status).toBe(200);
      const phone = await send('put', `/guests/${guest.id}`, {phone: '3415551234', documentNumber: '123', cityId: ids.city, country: 'Argentina'});
      expect(phone.status).toBe(200);

      expect((await send('put', `/users/${user.id}`, {username: 'otra vieja'})).status).toBe(400);
      expect((await send('put', `/guests/${guest.id}`, {documentNumber: '1'})).status).toBe(400);
    });

    it('a password change follows the registration rules', async () => {
      const user = (await User.findOne({where: {username: 'admin1'}}))!;

      expect((await send('put', `/users/${user.id}`, {password: 'corta1'})).body.fields).toHaveProperty('password');
    });
  });

  describe('amenity prices for the same amenity', () => {
    const price = (body: object) => send('post', '/amenity-prices', {amenityId: ids.amenity, price: 10, validFrom: '2026-01-01', ...body});

    it('rejects two that start the same day: which one applies would be arbitrary', async () => {
      const first = await price({});
      expect((await price({price: 99})).status).toBe(409);

      const second = await price({validFrom: '2026-02-01'});
      expect((await send('put', `/amenity-prices/${second.body.id}`, {validFrom: '2026-01-01'})).status).toBe(409);
      expect((await send('put', `/amenity-prices/${first.body.id}`, {price: 12, validFrom: '2026-01-01'})).status).toBe(200);
    });

    // El vigente es el que empezó último, así que un aumento no obliga a cerrar el anterior.
    it('a newer one can overlap the previous one', async () => {
      await price({});
      expect((await price({price: 20, validFrom: '2026-03-01'})).status).toBe(201);
    });
  });

  describe('reservations', () => {
    const reserve = (body: object) =>
      send('post', '/reservations', {startDate: '2027-01-10', endDate: '2027-01-12', guestId: ids.guest, roomId: 1, ...body});

    it.each(['mañana', '10/01/2027', '2027-1-10', '2027-02-30'])('explains that %s is not a valid date', async (startDate) => {
      const res = await reserve({startDate});

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('AAAA-MM-DD');
    });

    it('quotes the stay when there is no total', async () => {
      const room = (await Room.findOne())!;
      const res = await reserve({roomId: room.id, totalAmount: null});

      expect(res.status).toBe(201);
      expect(Number((await Reservation.findByPk(res.body.reservation.id))!.totalAmount)).toBe(200);
    });

    it('rejects a negative total', async () => {
      expect((await reserve({totalAmount: -1})).status).toBe(400);
      expect((await send('put', `/reservations/${ids.reservation}`, {totalAmount: -1})).status).toBe(400);
    });
  });
});
