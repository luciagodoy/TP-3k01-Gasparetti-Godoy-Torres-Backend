import {beforeEach, describe, expect, it} from 'vitest';
import request from 'supertest';
import app from '../../app';
import {City, Guest, Province, Role, User} from '../../entities';

// Sin ningún admin nadie puede gestionar cuentas, y la API no permite crear otro.
describe('The last admin account', () => {
  let admin: User;
  let token: string;

  beforeEach(async () => {
    admin = await User.create({username: 'admin1', email: 'admin1@example.com', password: 'clave123', role: Role.ADMIN});
    const res = await request(app).post('/api/auth/login').send({username: 'admin1', password: 'clave123'});
    token = res.body.token;
  });

  const put = (id: number, body: object) => request(app).put(`/api/users/${id}`).set('Authorization', `Bearer ${token}`).send(body);
  const del = (path: string) => request(app).delete(path).set('Authorization', `Bearer ${token}`);
  const secondAdmin = () => User.create({username: 'admin2', email: 'admin2@example.com', password: 'clave123', role: Role.ADMIN});

  const giveGuestProfile = async (userId: number) => {
    const province = await Province.create({name: 'Santa Fe'});
    const city = await City.create({name: 'Rosario', provinceId: province.id});
    return Guest.create({phone: null, documentNumber: '30111222', cityId: city.id, country: 'Argentina', userId});
  };

  it.each([Role.EMPLOYEE, Role.GUEST])('cannot be given the role %s', async (role) => {
    const res = await put(admin.id, {role});

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Es el único administrador');
    expect((await admin.reload()).role).toBe(Role.ADMIN);
  });

  it('cannot be left without a role', async () => {
    expect((await put(admin.id, {role: null})).status).toBe(400);
    expect((await admin.reload()).role).toBe(Role.ADMIN);
  });

  it('cannot be deleted', async () => {
    expect((await del(`/api/users/${admin.id}`)).status).toBe(409);
    expect(await User.findByPk(admin.id)).not.toBeNull();
  });

  // Borrar un huésped borra su cuenta de usuario.
  it('cannot be deleted through its guest profile', async () => {
    const guest = await giveGuestProfile(admin.id);

    expect((await del(`/api/guests/${guest.id}`)).status).toBe(409);
    expect(await User.findByPk(admin.id)).not.toBeNull();
    expect(await Guest.findByPk(guest.id)).not.toBeNull();
  });

  it('can edit its other data keeping the role', async () => {
    const res = await put(admin.id, {username: 'jefa', role: Role.ADMIN});

    expect(res.status).toBe(200);
    expect(res.body.username).toBe('jefa');
  });

  it('with another admin, one can be demoted but not the one that remains', async () => {
    const other = await secondAdmin();

    expect((await put(other.id, {role: Role.EMPLOYEE})).status).toBe(200);
    expect((await put(admin.id, {role: Role.EMPLOYEE})).status).toBe(409);
  });

  it('with another admin, one can be deleted', async () => {
    const other = await secondAdmin();

    expect((await del(`/api/users/${other.id}`)).status).toBe(204);
  });

  it('does not stop deleting other accounts', async () => {
    const employee = await User.create({username: 'emp', email: 'emp@example.com', password: 'clave123', role: Role.EMPLOYEE});

    expect((await del(`/api/users/${employee.id}`)).status).toBe(204);
  });
});
