import {setupTests, dbpg, createMockQueryResult} from '../pg-lightquery/test-setup';
import {ECommerceOrderService} from './real-world-scenarios.ecommerce.setup';
import {LMSCourseService} from './real-world-scenarios.lms.setup';

/**
 * Real-world scenario tests demonstrating complete reusability
 * across different domains and business contexts
 */

describe('Real-World Scenarios - Complete Reusability Demonstration', () => {
	setupTests();

	let ecommerceService: ECommerceOrderService;
	let lmsService: LMSCourseService;

	beforeEach(() => {
		ecommerceService = new ECommerceOrderService();
		lmsService = new LMSCourseService();
	});

	describe('Learning Management System Course Management', () => {
		it('should create course with instructor enrollment and initial assignments', async () => {
			const courseData = {
				title: 'Advanced JavaScript Concepts',
				instructorId: 42,
				description: 'Deep dive into advanced JS topics',
			};

			const initialAssignments = [
				{title: 'Introduction Assignment', maxPoints: 50},
				{title: 'Midterm Project', maxPoints: 150},
				{title: 'Final Exam', maxPoints: 200},
			];

			const expectedCourse = {
				id: 1,
				...courseData,
				status: 'active',
			};

			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedCourse]));

			const courseSetup = lmsService.createCourseWithSetup(courseData, initialAssignments, true);
			const sql = courseSetup.queries[0].sqlText;

			// Should contain course, instructor enrollment, and assignment CTEs
			expect(sql).toContain('WITH new_course AS');
			expect(sql).toContain(',\ninstructor_enrollment AS');
			expect(sql).toContain(',\ninitial_assignment_0 AS');
			expect(sql).toContain(',\ninitial_assignment_1 AS');
			expect(sql).toContain(',\ninitial_assignment_2 AS');

			// Should contain all table inserts
			expect(sql).toContain('INSERT INTO courses');
			expect(sql).toContain('INSERT INTO enrollments');
			expect(sql).toContain('INSERT INTO assignments');

			// Should contain assignment titles
			expect(courseSetup.queries[0].values).toContain('Introduction Assignment');
			expect(courseSetup.queries[0].values).toContain('Midterm Project');
			expect(courseSetup.queries[0].values).toContain('Final Exam');

			const result = await courseSetup.execute();
			expect(result[0].rows).toEqual([expectedCourse]);
		});

		it('should create minimal course without instructor enrollment', async () => {
			const courseData = {
				title: 'Basic Python',
				instructorId: 24,
			};

			const expectedCourse = {
				id: 2,
				...courseData,
				status: 'active',
			};

			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedCourse]));

			const minimalCourse = lmsService.createCourseWithSetup(courseData, [], false);
			const sql = minimalCourse.queries[0].sqlText;

			// Should only contain course CTE
			expect(sql).toContain('WITH new_course AS');
			expect(sql).not.toContain('instructor_enrollment AS');
			expect(sql).not.toContain('initial_assignment');

			// Should only contain course insert
			expect(sql).toContain('INSERT INTO courses');
			expect(sql).not.toContain('INSERT INTO enrollments');
			expect(sql).not.toContain('INSERT INTO assignments');

			const result = await minimalCourse.execute();
			expect(result[0].rows).toEqual([expectedCourse]);
		});

		it('should enroll multiple students in existing course', async () => {
			const courseId = 5;
			const studentIds = [101, 102, 103, 104, 105];

			const expectedCourse = {id: courseId, title: 'Existing Course'};
			(dbpg.query as jest.Mock).mockResolvedValue(createMockQueryResult([expectedCourse]));

			const batchEnrollment = lmsService.enrollStudentsInCourse(courseId, studentIds);
			const sql = batchEnrollment.queries[0].sqlText;

			// Should contain course reference and all enrollment CTEs
			expect(sql).toContain('WITH course_ref AS');
			expect(sql).toContain(',\nenrollment_0 AS');
			expect(sql).toContain(',\nenrollment_1 AS');
			expect(sql).toContain(',\nenrollment_2 AS');
			expect(sql).toContain(',\nenrollment_3 AS');
			expect(sql).toContain(',\nenrollment_4 AS');

			// Should contain all student IDs in values
			studentIds.forEach((studentId) => {
				expect(batchEnrollment.queries[0].values).toContain(studentId);
			});

			const result = await batchEnrollment.execute();
			expect(result[0].rows).toEqual([expectedCourse]);
		});
	});
});
