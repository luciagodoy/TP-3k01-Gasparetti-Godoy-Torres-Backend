import {Transaction} from 'sequelize';
import {sequelize} from '../config/database';

// Transacción administrada: confirma cuando `work` se resuelve y hace rollback cuando
// lanza un error, así los servicios nunca llaman a commit/rollback a mano. Vive en la
// capa de datos para que los servicios no importen la conexión del ORM.
//
// READ COMMITTED: cada lectura ve lo último confirmado. Los servicios bloquean una fila (la
// habitación, el cupo...) y después leen para decidir. Con el nivel por defecto esa lectura puede
// mostrar datos de antes de esperar el bloqueo: en TiDB, los de cuando empezó la transacción.
export const runInTransaction = <T>(work: (transaction: Transaction) => Promise<T>): Promise<T> =>
  sequelize.transaction({isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED}, work);
