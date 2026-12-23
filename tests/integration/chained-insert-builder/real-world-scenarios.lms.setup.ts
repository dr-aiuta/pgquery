import {createChainedInsert} from '../../../src/utils/chained-insert-builder';
import {EnhancedTableBase} from '../../../src/core/table-base-extensions';
import {DatabaseOperations} from '../../../src/core/database-operations';
import {TableDefinition, ColumnDefinition} from '../../../src/types/core-types';

// Learning Management System scenario
export type CoursesSchema = {
	id: ColumnDefinition;
	title: ColumnDefinition;
	instructorId: ColumnDefinition;
	description: ColumnDefinition;
	status: ColumnDefinition;
};

export type EnrollmentsSchema = {
	id: ColumnDefinition;
	courseId: ColumnDefinition;
	studentId: ColumnDefinition;
	enrolledAt: ColumnDefinition;
	status: ColumnDefinition;
};

export type AssignmentsSchema = {
	id: ColumnDefinition;
	courseId: ColumnDefinition;
	title: ColumnDefinition;
	dueDate: ColumnDefinition;
	maxPoints: ColumnDefinition;
};

export const coursesTableDef: TableDefinition<CoursesSchema> = {
	tableName: 'courses',
	schema: {
		columns: {
			id: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
			title: {type: 'TEXT', notNull: true},
			instructorId: {type: 'INTEGER', notNull: true},
			description: {type: 'TEXT'},
			status: {type: 'TEXT', notNull: true, default: 'draft'},
		},
	},
};

export const enrollmentsTableDef: TableDefinition<EnrollmentsSchema> = {
	tableName: 'enrollments',
	schema: {
		columns: {
			id: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
			courseId: {type: 'INTEGER', notNull: true},
			studentId: {type: 'INTEGER', notNull: true},
			enrolledAt: {type: 'TIMESTAMP WITHOUT TIME ZONE', notNull: true, default: 'NOW()'},
			status: {type: 'TEXT', notNull: true, default: 'active'},
		},
	},
};

export const assignmentsTableDef: TableDefinition<AssignmentsSchema> = {
	tableName: 'assignments',
	schema: {
		columns: {
			id: {type: 'INTEGER', primaryKey: true, autoIncrement: true},
			courseId: {type: 'INTEGER', notNull: true},
			title: {type: 'TEXT', notNull: true},
			dueDate: {type: 'TIMESTAMP WITHOUT TIME ZONE'},
			maxPoints: {type: 'INTEGER', notNull: true, default: 100},
		},
	},
};

// Learning Management System service class
export class LMSCourseService extends EnhancedTableBase<CoursesSchema> {
	constructor() {
		super(coursesTableDef);
		this.registerRelatedTable('enrollments', {tableDefinition: enrollmentsTableDef});
		this.registerRelatedTable('assignments', {tableDefinition: assignmentsTableDef});
	}

	/**
	 * Create a complete course with automatic instructor enrollment and initial assignments
	 */
	public createCourseWithSetup(
		courseData: {title: string; instructorId: number; description?: string},
		initialAssignments: Array<{title: string; dueDate?: Date; maxPoints?: number}> = [],
		autoEnrollInstructor = true
	) {
		let builder = this.createChainedInsert().insert(
			'new_course',
			this.db,
			{
				...courseData,
				status: 'active',
			},
			{allowedColumns: '*', returnField: '*'}
		);

		// Auto-enroll instructor
		if (autoEnrollInstructor) {
			builder = builder.insertWithReference(
				'instructor_enrollment',
				this.getRelatedTable('enrollments'),
				{
					studentId: courseData.instructorId,
					status: 'instructor',
				},
				{
					from: 'new_course',
					field: 'id',
					to: 'courseId',
				},
				{allowedColumns: '*'}
			);
		}

		// Add initial assignments
		initialAssignments.forEach((assignment, index) => {
			builder = builder.insertWithReference(
				`initial_assignment_${index}`,
				this.getRelatedTable('assignments'),
				assignment,
				{
					from: 'new_course',
					field: 'id',
					to: 'courseId',
				},
				{allowedColumns: '*'}
			);
		});

		return builder.selectFrom('new_course').build();
	}

	/**
	 * Enroll multiple students in a course
	 */
	public enrollStudentsInCourse(courseId: number, studentIds: number[]) {
		const coursesDb = new DatabaseOperations(coursesTableDef);

		let builder = createChainedInsert().insert('course_ref', coursesDb, {id: courseId}, {allowedColumns: '*', returnField: '*'});

		studentIds.forEach((studentId, index) => {
			builder = builder.insertWithReference(
				`enrollment_${index}`,
				this.getRelatedTable('enrollments'),
				{
					studentId,
					status: 'active',
				},
				{
					from: 'course_ref',
					field: 'id',
					to: 'courseId',
				},
				{allowedColumns: '*'}
			);
		});

		return builder.selectFrom('course_ref').build();
	}
}
