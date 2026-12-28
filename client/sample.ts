import { blank } from './rules.ts'
export const sample = [
  ['Cedar Labs', 'Backend Engineer', 'Interview', 'C# .NET PostgreSQL AWS'],
  ['Pacific Works', 'Full Stack Developer', 'Applied', 'React TypeScript Node.js SQL'],
  ['Orbit Example', 'Data Engineer', 'Saved', 'Python Spark PostgreSQL AWS'],
  ['Pine Systems', 'Software Engineer II', 'Interview', 'React TypeScript C# .NET'],
  ['Heron Cloud', 'Platform Engineer', 'Applied', 'AWS Python PostgreSQL'],
  ['Fieldstone', 'Senior Developer', 'Offer', 'C# .NET React SQL'],
  ['Blue Peak', 'Product Engineer', 'Saved', 'React TypeScript Node.js'],
  ['Elm Studio', 'Full Stack Engineer', 'Applied', 'React TypeScript PostgreSQL AWS'],
  ['Delta Example', 'API Developer', 'Rejected', 'Java AWS PostgreSQL'],
  ['Northline', 'Cloud Engineer', 'Closed', 'AWS Python'],
  ['Fern Works', 'Backend Developer', 'Applied', 'C# .NET PostgreSQL'],
  ['Daymark', 'Software Developer', 'Saved', 'TypeScript React Java'],
].map(([company, role, stage, jd]) => ({ ...blank, company, role, stage, jd }))
