import {beforeEach, describe, expect, it} from 'vitest';
import request from 'supertest';
import app from '../../app';
import {City, Guest, Province, Reservation, ReservationStatus, Role, Room, RoomCategory, RoomStatus, User} from '../../entities';

describe('Room status', () => {
  let token: string;
  let categoryId: number;

  beforeEach(async () => {
    await User.create({username: 'staff1', email: 'staff1@example.com', password: 'clave123', role: Role.EMPLOYEE});
    const res = await request(app).post('/api/auth/login').send({username: 'staff1', password: 'clave123'});
    token = res.body.token;
    categoryId = (await RoomCategory.create({name: 'Standard', capacity: 2, pricePerNight: 100})).id;
  });

  const put = (id: number, body: object) => request(app).put(`/api/rooms/${id}`).set('Authorization', `Bearer ${token}`).send(body);
  const post = (body: object) => request(app).post('/api/rooms').set('Authorization', `Bearer ${token}`).send(body);
  const createRoom = (status: RoomStatus) => Room.create({number: 101, floor: 1, status, categoryId});

  const createReservation = async (roomId: number, status: ReservationStatus) => {
    const province = await Province.create({name: 'Santa Fe'});
    const city = await City.create({name: 'Rosario', provinceId: province.id});
    const user = await User.create({username: 'guest1', email: 'guest1@example.com', password: 'clave123', role: Role.GUEST});
    const guest = await Guest.create({phone: null, documentNumber: '30111222', cityId: city.id, country: 'Argentina', userId: user.id});
    return Reservation.create({startDate: '2026-11-02', endDate: '2026-11-05', status, totalAmount: 300, guestId: guest.id, roomId});
  };

  it.each([RoomStatus.AVAILABLE, RoomStatus.MAINTENANCE])('during a stay it cannot be changed to %s', async (status) => {
    const room = await createRoom(RoomStatus.OCCUPIED);
    const stay = await createReservation(room.id, ReservationStatus.CHECKED_IN);

    const res = await put(room.id, {status});

    expect(res.status).toBe(409);
    expect(res.body.message).toContain(`#${stay.id}`);
    expect((await room.reload()).status).toBe(RoomStatus.OCCUPIED);
  });

  it('cannot be marked as occupied without a check-in, not even with a pending reservation', async () => {
    const room = await createRoom(RoomStatus.AVAILABLE);
    await createReservation(room.id, ReservationStatus.PENDING);

    const res = await put(room.id, {status: RoomStatus.OCCUPIED});

    expect(res.status).toBe(409);
    expect((await room.reload()).status).toBe(RoomStatus.AVAILABLE);
  });

  // El formulario manda siempre el estado, aunque sólo se haya cambiado otro campo.
  it('during a stay the other fields can be edited sending the same status', async () => {
    const room = await createRoom(RoomStatus.OCCUPIED);
    await createReservation(room.id, ReservationStatus.CHECKED_IN);

    const res = await put(room.id, {number: 205, floor: 2, status: RoomStatus.OCCUPIED, categoryId});

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({number: 205, floor: 2, status: RoomStatus.OCCUPIED});
  });

  it('goes to maintenance and back when nobody is staying', async () => {
    const room = await createRoom(RoomStatus.AVAILABLE);
    await createReservation(room.id, ReservationStatus.PENDING);

    expect((await put(room.id, {status: RoomStatus.MAINTENANCE})).status).toBe(200);
    expect((await put(room.id, {status: RoomStatus.AVAILABLE})).status).toBe(200);
  });

  it('a room left as occupied with no stay can be freed', async () => {
    const room = await createRoom(RoomStatus.OCCUPIED);
    await createReservation(room.id, ReservationStatus.CHECKED_OUT);

    expect((await put(room.id, {status: RoomStatus.AVAILABLE})).status).toBe(200);
  });

  it.each(['rota', '', null])('rejects %j as a status when editing', async (status) => {
    const room = await createRoom(RoomStatus.AVAILABLE);

    expect((await put(room.id, {status})).status).toBe(400);
    expect((await room.reload()).status).toBe(RoomStatus.AVAILABLE);
  });

  it('a new room cannot start as occupied or with an unknown status', async () => {
    expect((await post({number: 101, floor: 1, categoryId, status: RoomStatus.OCCUPIED})).status).toBe(409);
    expect((await post({number: 101, floor: 1, categoryId, status: 'rota'})).status).toBe(400);
    expect(await Room.count()).toBe(0);
    expect((await post({number: 101, floor: 1, categoryId, status: RoomStatus.MAINTENANCE})).status).toBe(201);
  });

  it('answers 404 for a room that does not exist', async () => {
    expect((await put(9999, {floor: 2})).status).toBe(404);
  });
});
