import {Transaction} from 'sequelize';
import {Role, User} from '../entities';
import {userRepository} from '../repositories/user.repository';
import {ConflictError} from '../shared/errors';

// Se llama antes de quitarle el rol a una cuenta o de borrarla. Sin ningún admin nadie podría
// gestionar cuentas, y la API no permite crear otro. Bloquea a todos los admins: si dos se
// degradan entre sí al mismo tiempo, el segundo pedido espera y ve que ya queda uno solo.
export const assertNotLastAdmin = async (user: User, transaction: Transaction): Promise<void> => {
  if (user.role !== Role.ADMIN) return;
  const admins = await userRepository.findAdminsForUpdate(transaction);
  if (admins.some((admin) => admin.id !== user.id)) return;
  throw new ConflictError(
    'Es el único administrador',
    'Asignale el rol de administrador a otra cuenta antes de cambiar el rol de esta o eliminarla.'
  );
};
