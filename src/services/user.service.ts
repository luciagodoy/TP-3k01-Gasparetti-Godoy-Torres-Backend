import {Transaction} from 'sequelize';
import {User, Role} from '../entities';
import {guestRepository} from '../repositories/guest.repository';
import {runInTransaction} from '../repositories/transaction';
import {userRepository} from '../repositories/user.repository';
import {FieldErrors, NotFoundError} from '../shared/errors';
import {emailError, normalizeEmail, passwordError, trimmed, usernameError} from '../shared/account-rules';
import {alreadyTaken, checked, oneOf, optional, Rules, validateChanges, validateNew} from '../shared/validation';
import {BaseService} from './base.service';
import {guestService} from './guest.service';
import {assertNotLastAdmin} from './last-admin';

export interface UserInput {
  username: string;
  email: string;
  password: string;
  role?: Role;
}

// Las mismas reglas que el registro de huéspedes.
const RULES: Rules<Required<UserInput>> = {
  username: checked(usernameError, trimmed),
  email: checked(emailError, normalizeEmail),
  password: checked(passwordError, String),
  role: oneOf('el rol', Role)
};
const NEW_RULES: Rules<Required<UserInput>> = {...RULES, role: optional(RULES.role, Role.GUEST)};

const assertNotTaken = async ({username, email}: Partial<UserInput>, transaction: Transaction, ownId?: number): Promise<void> => {
  const [sameUsername, sameEmail] = await Promise.all([
    username !== undefined ? userRepository.findByUsername(username, transaction) : null,
    email !== undefined ? userRepository.findByEmail(email, transaction) : null
  ]);
  const taken: FieldErrors = {
    ...(sameUsername && sameUsername.id !== ownId && {username: 'Ese nombre de usuario ya está en uso.'}),
    ...(sameEmail && sameEmail.id !== ownId && {email: 'Ya existe una cuenta con ese email.'})
  };
  if (Object.keys(taken).length > 0) throw alreadyTaken(taken);
};

class UserService extends BaseService<User> {
  protected readonly notFoundMessage = 'Usuario no encontrado';
  protected readonly deleteBlockedMessage = 'El usuario tiene registros asociados.';

  list(): Promise<User[]> {
    return this.repository.findAll();
  }

  async create(input: UserInput): Promise<User> {
    const data = validateNew(input, NEW_RULES);
    return runInTransaction(async (transaction) => {
      await assertNotTaken(data, transaction);
      return this.repository.create(data, {transaction});
    });
  }

  async update(id: number, input: Partial<UserInput>): Promise<User> {
    return runInTransaction(async (transaction) => {
      const user = await this.getById(id, {transaction});
      const {username, email, role} = user;
      const changes = validateChanges(input, RULES, {username, email, role});
      await assertNotTaken(changes, transaction, id);
      if (changes.role !== undefined) await assertNotLastAdmin(user, transaction);
      // La contraseña se hashea en el hook beforeSave de la entidad.
      return this.repository.update(user, changes, {transaction});
    });
  }

  // Borrar la cuenta borra su perfil de huésped: se aplica la misma regla que al borrar el huésped.
  async remove(id: number): Promise<void> {
    await runInTransaction(async (transaction) => {
      const user = await this.repository.findById(id, {transaction});
      if (!user) throw new NotFoundError(this.notFoundMessage);
      await assertNotLastAdmin(user, transaction);
      const guest = await guestRepository.findByUserId(user.id, transaction);
      if (guest) await guestService.assertNoActiveReservations(guest.id, transaction);
      await this.repository.delete(user, {transaction});
    });
  }
}

export const userService = new UserService(userRepository);
