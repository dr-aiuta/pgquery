import {WriteData} from '../../src';
import {usersColumns} from '../tables/definitions/users';

/**
 * The data of an insert or an update takes null for any column, because null writes NULL.
 * The lines marked @ts-expect-error must fail to compile. ts-jest reports an unused marker as an error,
 * so this file fails if the type stops checking a value.
 */
type UsersWriteData = WriteData<typeof usersColumns>;

describe('WriteData', () => {
	it('accepts null, a value of the column type, or a missing key', () => {
		const cleared: UsersWriteData = {name: 'Ann', email: null};
		const partial: UsersWriteData = {};

		expect(cleared.email).toBeNull();
		expect(partial).toEqual({});
	});

	it('rejects a value of another type, and a key that is not a column', () => {
		// @ts-expect-error a number is not a value of a TEXT column
		const wrongType: UsersWriteData = {name: 1};
		// @ts-expect-error nmae is not a column
		const wrongKey: UsersWriteData = {nmae: 'Ann'};

		expect(wrongType).toBeDefined();
		expect(wrongKey).toBeDefined();
	});
});
