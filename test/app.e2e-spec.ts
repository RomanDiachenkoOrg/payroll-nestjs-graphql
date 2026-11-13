import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';

describe('Payroll API (e2e)', () => {
  let app: NestExpressApplication;
  let token: string;

  const gql = (query: string, variables?: Record<string, unknown>, auth = true) => {
    const req = request(app.getHttpServer()).post('/graphql').send({ query, variables });
    return auth ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health reports ok', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'ok' });
  });

  it('rejects a wrong password', async () => {
    const res = await gql('mutation($i: LoginInput!) { login(input: $i) { accessToken } }', { i: { email: 'admin@acme.test', password: 'nope' } }, false);
    expect(res.body.errors[0].message).toBe('Invalid email or password');
  });

  it('logs in and queries employees with their department', async () => {
    const login = await gql(
      'mutation($i: LoginInput!) { login(input: $i) { accessToken user { role } } }',
      { i: { email: 'admin@acme.test', password: 'Passw0rd!' } },
      false,
    );
    expect(login.body.data.login.user.role).toBe('ADMIN');
    token = login.body.data.login.accessToken;

    const res = await gql('{ employees(filter: { search: "Lopez" }) { total items { fullName department { name } } } }');
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.employees.total).toBe(1);
    expect(res.body.data.employees.items[0]).toEqual({ fullName: 'Maria Lopez', department: { name: 'Engineering' } });
  });

  it('requires authentication for protected queries', async () => {
    const res = await gql('{ payRuns { id } }', undefined, false);
    expect(res.body.errors[0].message).toMatch(/Authentication required/);
  });

  it('lists the seeded pay runs', async () => {
    const res = await gql('{ payRuns { label status employeeCount } }');
    const runs = res.body.data.payRuns;
    expect(runs).toHaveLength(3);
    expect(runs.filter((r: { status: string }) => r.status === 'PAID')).toHaveLength(2);
  });

  it('protects the admin console', async () => {
    await request(app.getHttpServer()).get('/admin/employees').expect(302).expect('Location', /\/admin\/login/);
    const page = await request(app.getHttpServer()).get('/admin/login').expect(200);
    expect(page.text).toContain('Sign in');
  });
});
