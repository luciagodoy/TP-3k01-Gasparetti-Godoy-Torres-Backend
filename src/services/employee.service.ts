import {Employee, EmployeeStatus} from '../entities';
import {employeeRepository} from '../repositories/employee.repository';
import {emailError, normalizePhone, phoneError, trimmed} from '../shared/account-rules';
import {checked, oneOf, optional, rejectDuplicate, Rules, text, validateChanges, validateNew} from '../shared/validation';
import {BaseService} from './base.service';

export interface EmployeeInput {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  position: string;
  status?: EmployeeStatus;
}

const RULES: Rules<Required<EmployeeInput>> = {
  firstName: text('el nombre'),
  lastName: text('el apellido'),
  email: checked((value) => (trimmed(value) ? emailError(value) : 'Completá el email.'), trimmed),
  phone: checked(phoneError, normalizePhone),
  position: text('el puesto'),
  status: optional(oneOf('el estado', EmployeeStatus), EmployeeStatus.ACTIVE)
};
const TAKEN = 'Ya existe un empleado con ese email.';

class EmployeeService extends BaseService<Employee> {
  protected readonly notFoundMessage = 'Empleado no encontrado';
  protected readonly deleteBlockedMessage = 'El empleado tiene registros asociados.';

  list(): Promise<Employee[]> {
    return this.repository.findAll();
  }

  async create(input: EmployeeInput): Promise<Employee> {
    return rejectDuplicate(this.repository.create(validateNew(input, RULES)), 'email', TAKEN);
  }

  async update(id: number, input: Partial<EmployeeInput>): Promise<Employee> {
    const employee = await this.getById(id);
    return rejectDuplicate(this.repository.update(employee, validateChanges(input, RULES, employee)), 'email', TAKEN);
  }
}

export const employeeService = new EmployeeService(employeeRepository);
