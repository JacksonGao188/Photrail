import { CoreServiceImpl } from '../auto-mwp2resh.service';

// 验收 AC-1: 按需求描述完成实现，并通过自动化验收
it('executes successfully', async () => {
  const svc = new CoreServiceImpl();
  const result = await svc.execute({ test: true });
  expect(result.ok).toBe(true);
});
