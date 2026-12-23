import {TableBase} from '../../../src/core/table-base';
import {TableDefinition} from '../../../src/types/core-types';
import {UsersSchema, usersColumns} from '../../tables/definitions/users';

export const usersDefinition: TableDefinition<UsersSchema> = {tableName: 'users', schema: {columns: usersColumns}};

// A table class for routes that pass request input: an explicit list, unknown keys ignored,
// a default limit and a limit ceiling.
export class PublicUsersTable extends TableBase<UsersSchema> {
	constructor() {
		super({tableName: 'users', maxLimit: 100, schema: {columns: usersColumns}});
	}

	public listUsers(requestQuery: Record<string, unknown>) {
		return this.select({
			allowedColumns: ['id', 'name', 'email'],
			// The default limit comes first, so a limit in the request replaces it. maxLimit then caps it.
			options: {where: {limit: 50, ...requestQuery}, ignoreUnknownKeys: true, columnsToReturn: ['id', 'name']},
		});
	}
}
