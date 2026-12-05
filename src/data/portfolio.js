// Single source of truth for all portfolio content.
const P = process.env.PUBLIC_URL || '';

// Photos for the stage poster and the About figure. Same-origin files in public/img/portrait,
// so they never taint the WebGL canvas.
const portraitUrl = (name, ext) => `${P}/img/portrait/${name}.${ext}`;
export const photos = {
  tall: { webp: portraitUrl('portrait-tall-1200', 'webp'), jpg: portraitUrl('portrait-tall-1200', 'jpg'), w: 716, h: 896 },
  square: { webp: portraitUrl('portrait-square-1000', 'webp'), jpg: portraitUrl('portrait-square-1000', 'jpg'), w: 616, h: 616 },
  wide: { webp: portraitUrl('portrait-wide-1200', 'webp'), jpg: portraitUrl('portrait-wide-1200', 'jpg'), w: 1200, h: 750 },
  heroAlt: 'Portrait of Kabilan GR',
  aboutAlt: 'Kabilan GR seated at a walnut table in front of a plain grey backdrop',
};

export const profile = {
  name: 'Kabilan GR',
  role: 'Lead Full-Stack Developer',
  company: 'Xpulsar',
  location: 'Chennai, Tamil Nadu, India',
  shortLocation: 'Chennai, India',
  roles: [
    'Lead Full-Stack Developer',
    'Software Architect',
    'Flutter Developer',
    'React & React Native Engineer',
    'AI Agent Orchestrator',
    'IoT & Embedded Systems Engineer',
    'Product Owner',
    'Product Developer',
  ],
  summary:
    'Lead Full-Stack Developer with 6+ years of experience building web, mobile and desktop products with React, React Native, Node.js and Java. I lead teams, own architecture and product decisions as a software architect and product owner, and ship across Web, Android, iOS and Desktop.',
  summaryMore:
    'Beyond day-to-day product work I build with AI-assisted development, orchestrate multi-agent and multi-model LLM workflows, and design IoT and embedded systems on ESP32, Arduino and Raspberry Pi.',
  contactLead:
    'Full-stack web and mobile, AI agent orchestration and IoT. The quickest way to reach me is LinkedIn.',
};

export const stats = {
  years: '6+',
  yearsLabel: 'Years of experience',
  companies: 5,
  companiesLabel: 'Companies',
  platforms: ['Web', 'Android', 'iOS', 'Desktop'],
  platformsLabel: 'Platforms shipped',
};

export const socials = [
  { id: 'github', label: 'GitHub', href: 'https://github.com/kabilangr' },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    href: 'https://www.linkedin.com/in/kabilan-gr-9749631b5/',
  },
];

export const skillCategories = [
  {
    id: 'frontend',
    short: 'Frontend',
    title: 'Frontend',
    items: ['React.js', 'Next.js', 'React Native', 'Angular', 'Angular Material', 'TypeScript', 'JavaScript', 'HTML5', 'CSS3', 'SCSS'],
  },
  {
    id: 'backend',
    short: 'Backend',
    title: 'Backend & Data',
    items: ['Node.js', 'Express.js', 'NestJS', 'Spring Boot', 'Core Java', 'Kotlin', 'MySQL', 'PostgreSQL', 'MongoDB', 'SQS'],
  },
  {
    id: 'mobile',
    short: 'Mobile',
    title: 'Mobile',
    items: ['Android', 'iOS', 'React Native', 'Flutter / Dart'],
  },
  {
    id: 'cloud',
    short: 'Cloud',
    title: 'Cloud & DevOps',
    items: ['Azure', 'AWS', 'Git / GitHub / GitLab / Bitbucket', 'CI/CD'],
  },
  {
    id: 'vibe',
    short: 'Vibe Coding',
    title: 'AI-Assisted Dev / Vibe Coding',
    highlight: true,
    items: ['Claude Code', 'Cursor', 'GitHub Copilot', 'v0 / Lovable / Bolt', 'Prompt engineering', 'Spec-driven development'],
  },
  {
    id: 'agents',
    short: 'Agents',
    title: 'AI Agent Orchestration & Multi-Agent',
    highlight: true,
    items: ['Claude Agent SDK', 'MCP servers', 'LangGraph', 'CrewAI', 'AutoGen', 'Tool use / function calling', 'RAG', 'Vector DBs', 'Multi-model routing', 'On-device LLMs (LiteRT-LM)'],
  },
  {
    id: 'iot',
    short: 'IoT',
    title: 'Hardware & IoT',
    highlight: true,
    items: ['ESP32', 'Arduino', 'Raspberry Pi', 'Sensors & actuators', 'MQTT', 'Embedded C/C++', 'MicroPython'],
  },
  {
    id: 'process',
    short: 'Process',
    title: 'Ways of Working',
    items: ['Agile / Scrum', 'JIRA', 'ClickUp', 'CRM (Freshworks)', 'Team leadership & mentoring'],
  },
];

export const experience = [
  {
    id: 'xpulsar',
    company: 'Xpulsar',
    location: '',
    role: 'Lead Full-Stack Developer',
    start: '12/2025',
    end: null,
    description:
      'Leads full-stack development across web and mobile, owns architecture and technical decisions, reviews code and mentors the team.',
  },
  {
    id: 'fountain-hills',
    company: 'Fountain Hills Technologies',
    location: 'Coimbatore',
    role: 'Lead Full Stack Developer',
    start: '04/2024',
    end: '09/2025',
    description: 'Led full-stack delivery across web and mobile products.',
  },
  {
    id: 'zoho',
    company: 'Zoho Corporation',
    location: 'Chennai',
    role: 'Member Technical Staff (Android & Web)',
    start: '02/2022',
    end: '08/2023',
    description: 'Built Android and web applications, including multi-platform apps and APK tooling.',
  },
  {
    id: 'altradimension',
    company: 'AltraDimension Technologies',
    location: 'Bangalore',
    role: 'Software Developer (Front-End)',
    start: '04/2021',
    end: '02/2022',
    description: 'Developed front-end features for web applications.',
  },
  {
    id: 'softsuave',
    company: 'SoftSuave Technologies',
    location: 'Chennai',
    role: 'Software Engineer',
    start: '01/2020',
    end: '01/2021',
    description: 'Started a software engineering career building and maintaining web applications.',
  },
];

export const featuredProject = {
  id: 'valam',
  title: 'Valam',
  tamil: 'Tamil for "prosperity"',
  categories: ['Mobile', 'AI'],
  url: 'https://valam.io',
  tagline:
    'A private, on-device personal finance app built in Flutter for Android and iOS.',
  features: [
    { text: 'Tracks accounts, transactions, credit cards, loans, money with friends and family, and investments.' },
    { text: '31 problem detectors, financial-health scores and forecasting.' },
    { text: 'Encrypted SQLite with hardware-backed keys (Android Keystore/StrongBox, iOS Secure Enclave).' },
    { text: 'No backend, no account and no analytics.', inList: false },
  ],
  privacy: ['No backend', 'No account', 'No analytics'],
  mathi: {
    title: 'Mathi, the on-device AI coach',
    text:
      'Mathi (Tamil "good sense", also "the moon") runs a local LLM through LiteRT-LM. It is an agent that talks only about money and draws on a 187-article knowledge base.',
    components: ['Orchestrator', 'Tools', 'Intent detection', 'Number checker', 'Policy filter', 'Topic guard'],
  },
  tags: ['Flutter', 'Dart', 'On-device AI', 'LiteRT-LM', 'AI agents', 'SQLite encryption'],
  screenshots: [
    { id: 'home', alt: 'Valam home screen showing net worth and accounts' },
    { id: 'coach', alt: 'Mathi AI coach chat inside Valam' },
    { id: 'wealth', alt: 'Valam wealth and investments screen' },
  ],
};

export const projectFilters = ['All', 'Web', 'Mobile', 'AI', 'CRM'];

export const projects = [
  {
    id: 'work-allocation',
    title: 'Work Allocation & Learning Platform',
    description: 'A platform for allocating work to people and tracking their learning.',
    categories: ['Web'],
    tags: ['React', 'Node.js'],
  },
  {
    id: 'quote-commerce',
    title: 'Quote Management & Commerce Platform',
    description: 'Quote management and commerce workflows in one platform, built as NestJS microservices on Azure with Cosmos DB.',
    categories: ['Web'],
    tags: ['React', 'NestJS', 'Azure', 'Cosmos DB'],
  },
  {
    id: 'company-website',
    title: 'Company Website with AI ChatBot',
    description: 'A company website with an integrated AI chatbot.',
    categories: ['Web', 'AI'],
    tags: ['Next.js', 'Payload CMS', 'Azure'],
  },
  {
    id: 'zoho-apps',
    title: 'Zoho Multi-platform Apps & APK tooling',
    description: 'Multi-platform applications and APK tooling built at Zoho.',
    categories: ['Mobile', 'Web'],
    tags: ['Android', 'Kotlin', 'Web'],
  },
  {
    id: 'wasfat',
    title: 'Wasfat App UX & Web App',
    description: 'User experience and interface work for the Wasfat app, plus a React web app on a serverless Python backend (AWS Lambda and DynamoDB).',
    categories: ['Mobile', 'Web'],
    tags: ['React', 'Python', 'Lambda', 'DynamoDB'],
  },
  {
    id: 'sothebys-crm',
    title: "Sotheby's CRM & Freshworks modules",
    description: 'CRM customisation and Freshworks modules.',
    categories: ['CRM'],
    tags: ['Freshworks', 'CRM'],
  },
];

export const education = {
  degree: 'B.E.',
  institution: 'Prince Shri Venkateshwara Padmavathy Engineering College',
  years: '2016 - 2020',
};

export const languages = [
  {
    name: 'English',
    code: 'EN',
    lang: 'en',
    level: 'Native',
    greeting: 'Hello',
    romanized: null,
    note: 'I think, write and present in English.',
  },
  {
    name: 'Tamil',
    code: 'TA',
    lang: 'ta',
    level: 'Native',
    greeting: 'வணக்கம்',
    romanized: 'Vanakkam',
    note: 'My mother tongue, and the language Valam and Mathi are named in.',
  },
];
