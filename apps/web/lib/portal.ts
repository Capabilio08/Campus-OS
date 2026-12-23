import { api, type ApiResult } from './api';
import { getCollege, type CollegeContext } from './context';

/** Loads one student-portal resource for the signed-in student. `college` is null when the login has no college. */
export async function portal<T>(path: string): Promise<{ college: CollegeContext | null; res: ApiResult<T> | null }> {
  const college = await getCollege();
  return { college, res: college ? await api<T>(`/v1/portal/${path}`, { collegeId: college.collegeId }) : null };
}
