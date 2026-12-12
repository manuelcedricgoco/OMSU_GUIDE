-- =============================================================================
-- OMSU-GUIDE · SAMPLE DATA — NOT OFFICIAL UNIVERSITY INFORMATION
--
-- Demonstration content so the public site and the admin portal can be tried
-- before the university encodes verified records. Every sample row has
-- is_sample = true, and the site shows a "sample data" banner while visitors
-- can see any of them. Programs, subjects and curricula here are illustrative,
-- modeled on the general structure of Philippine CHED programs; they are NOT
-- the official curricula of OMSU Mamburao Campus.
--
-- Also loaded (not marked sample, kept by remove_sample_data.sql): general
-- glossary terms, platform FAQs, links to government agencies and the
-- interest-assessment questions. Review them before going live.
--
-- Load:   run this file once (Supabase SQL editor or psql).
-- Remove: run remove_sample_data.sql.
-- The load appears in the audit trail with no staff account attached.
-- =============================================================================
begin;

do $$
begin
  if exists (select 1 from public.departments where is_sample) then
    raise exception 'Sample data is already loaded. Run remove_sample_data.sql first to reload it.';
  end if;
end;
$$;

-- Published records are normally created only through the review workflow.
-- This bulk load switches the workflow flag on for this transaction only.
select set_config('app.workflow', 'on', true);

-- -----------------------------------------------------------------------------
-- Departments
-- -----------------------------------------------------------------------------
insert into public.departments (code, name, description, location, is_sample) values
  ('CSD', 'Computing Studies Department', 'Sample department offering the information technology program.', 'Mamburao Campus (sample location)', true),
  ('BMD', 'Business and Management Department', 'Sample department offering business administration programs.', 'Mamburao Campus (sample location)', true),
  ('TED', 'Teacher Education Department', 'Sample department offering teacher education programs.', 'Mamburao Campus (sample location)', true);

-- -----------------------------------------------------------------------------
-- Subjects (department null = shared general education / institutional subject)
-- -----------------------------------------------------------------------------
insert into public.subjects (subject_code, subject_name, units, lecture_units, laboratory_units, category,
                             department_id, status, published_at, description, simplified_description, skills, is_sample)
select v.code, v.name, v.units, v.lec, v.lab, v.cat,
       (select d.id from public.departments d where d.code = v.dept),
       v.status, case when v.status = 'published' then now() end,
       v.descr, v.simple, v.skills, true
from (values
  ('GEC 1', 'Understanding the Self', 3, 3, 0, 'general_education', null, 'published',
   'Explores the nature of identity and the forces that shape the self, drawing on philosophy, psychology, sociology and anthropology.',
   'You reflect on who you are, how you grow, and how family, culture and society shape you.', array['Self-awareness']),
  ('GEC 2', 'Readings in Philippine History', 3, 3, 0, 'general_education', null, 'published',
   'Examines Philippine history through primary sources, analyzing their context, content and perspective.',
   'You read original documents from the past and learn to judge what they really say about Philippine history.', array['Critical reading of sources']),
  ('GEC 3', 'The Contemporary World', 3, 3, 0, 'general_education', null, 'published',
   'Introduces globalization and its economic, political, social and cultural effects on the Philippines and the world.',
   'You learn how the world is connected today and how global events affect everyday life in the Philippines.', array['Global awareness']),
  ('GEC 4', 'Mathematics in the Modern World', 3, 3, 0, 'general_education', null, 'published',
   'Covers the nature of mathematics, patterns, data management, logic and their applications in daily life.',
   'You use math to spot patterns, read data and solve real problems, not just to compute answers.', array['Quantitative reasoning', 'Data interpretation']),
  ('GEC 5', 'Purposive Communication', 3, 3, 0, 'general_education', null, 'published',
   'Develops communication skills for academic, professional and multicultural settings across different media.',
   'You practice writing, speaking and presenting clearly for school, work and online audiences.', array['Writing', 'Public speaking']),
  ('GEC 6', 'Art Appreciation', 3, 3, 0, 'general_education', null, 'published',
   'Introduces the nature, functions and forms of art, with emphasis on Philippine art and its cultural context.',
   'You learn to look at paintings, music, film and local crafts and explain what makes them meaningful.', array['Art appreciation']),
  ('GEC 7', 'Science, Technology and Society', 3, 3, 0, 'general_education', null, 'published',
   'Examines how science and technology shape society and how society influences scientific and technological development.',
   'You discuss how inventions and discoveries change lives, and the choices people make about them.', array['Critical thinking']),
  ('GEC 8', 'Ethics', 3, 3, 0, 'general_education', null, 'published',
   'Covers moral principles and frameworks for making sound ethical decisions as individuals and as members of society.',
   'You learn ways to think through right and wrong and to explain the reasons behind your decisions.', array['Ethical reasoning']),
  ('GEE 1', 'Living in the IT Era', 3, 3, 0, 'general_education', null, 'published',
   'Discusses the development of information technology and its impact on personal, social and professional life.',
   'You explore how computers, the internet and social media affect how people live, work and communicate.', array['Digital literacy']),
  ('GEE 2', 'The Entrepreneurial Mind', 3, 3, 0, 'general_education', null, 'published',
   'Introduces the entrepreneurial mindset, opportunity recognition and the basics of starting a small business.',
   'You learn how entrepreneurs spot opportunities and turn an idea into a simple business plan.', array['Opportunity spotting']),
  ('GEE 3', 'Gender and Society', 3, 3, 0, 'general_education', null, 'published',
   'Examines gender concepts, roles and issues in Philippine society and promotes gender sensitivity and equality.',
   'You discuss how ideas about gender shape opportunities and how to treat everyone fairly.', array['Gender sensitivity']),
  ('RIZAL', 'Life and Works of Rizal', 3, 3, 0, 'general_education', null, 'published',
   'Studies the life, writings and ideas of Jose Rizal, as required by Republic Act No. 1425.',
   'You read about Rizal''s life and novels and discuss why his ideas still matter today.', array['Historical analysis']),
  ('PATHFIT 1', 'Movement Competency Training', 2, 2, 0, 'physical_education', null, 'published',
   'Develops fundamental movement patterns, body awareness and basic fitness through guided physical activity.',
   'You learn basic movements, stretching and simple exercises that build a healthy body.', array['Body awareness']),
  ('PATHFIT 2', 'Exercise-based Fitness Activities', 2, 2, 0, 'physical_education', null, 'published',
   'Applies exercise principles to plan and perform activities that improve health-related fitness.',
   'You plan and do workouts that improve your strength, endurance and flexibility.', array['Fitness planning']),
  ('PATHFIT 3', 'Dance and Rhythmic Activities', 2, 2, 0, 'physical_education', null, 'published',
   'Develops fitness and coordination through dance forms, including Philippine folk dances.',
   'You learn dances, including Filipino folk dances, as a fun way to stay active.', array['Coordination']),
  ('PATHFIT 4', 'Sports and Recreation', 2, 2, 0, 'physical_education', null, 'published',
   'Develops fitness, teamwork and sportsmanship through individual, dual and team sports.',
   'You play sports, learn the rules and practice teamwork and fair play.', array['Teamwork']),
  ('NSTP 1', 'National Service Training Program 1', 3, 3, 0, 'nstp', null, 'published',
   'Civic welfare, literacy or military training component that develops civic consciousness and service to the community (Republic Act No. 9163).',
   'You learn about community service and citizenship through one of the NSTP components.', array['Civic responsibility']),
  ('NSTP 2', 'National Service Training Program 2', 3, 3, 0, 'nstp', null, 'published',
   'Continuation of NSTP 1 through the planning and implementation of community service projects.',
   'You and your classmates plan and carry out a real project that helps a community.', array['Community project planning']),

  -- Information technology (CSD)
  ('IT 101', 'Introduction to Computing', 3, 2, 1, 'core', 'CSD', 'published',
   'Covers computer hardware, software, data representation and the basic concepts of information technology.',
   'You learn how computers work inside and out, from parts and files to how data is stored.', array['Computer literacy', 'Problem solving']),
  ('IT 102', 'Computer Programming 1', 3, 2, 1, 'core', 'CSD', 'published',
   'Introduces programming fundamentals: algorithms, variables, control structures, functions and arrays in a structured language.',
   'You write your first programs and learn to give a computer step-by-step instructions.', array['Logical thinking', 'Programming', 'Debugging']),
  ('IT 103', 'Computer Programming 2', 3, 2, 1, 'core', 'CSD', 'published',
   'Continues programming with structures, file handling, recursion and an introduction to object-oriented concepts.',
   'You build bigger programs that save data to files and reuse code in smarter ways.', array['Programming', 'Problem solving']),
  ('IT 104', 'Discrete Mathematics', 3, 3, 0, 'core', 'CSD', 'published',
   'Covers logic, sets, relations, functions, counting, graphs and trees as foundations of computing.',
   'You learn the math behind computing, such as logic and graphs, used in programming and networks.', array['Logical reasoning']),
  ('IT 105', 'Introduction to Human Computer Interaction', 3, 2, 1, 'major', 'CSD', 'published',
   'Introduces user-centered design, usability principles and the evaluation of interactive systems.',
   'You learn how to design apps and screens that are easy and pleasant for people to use.', array['Interface design', 'Usability testing']),
  ('IT 201', 'Data Structures and Algorithms', 3, 2, 1, 'core', 'CSD', 'published',
   'Covers lists, stacks, queues, trees, graphs, hashing, sorting, searching and algorithm efficiency.',
   'You learn smart ways to organize data so programs stay fast, even with lots of information.', array['Algorithm design', 'Programming']),
  ('IT 202', 'Object-Oriented Programming', 3, 2, 1, 'major', 'CSD', 'published',
   'Develops object-oriented programs using classes, inheritance, polymorphism and encapsulation.',
   'You learn to model real things, like students or products, as objects in your programs.', array['Object-oriented design', 'Programming']),
  ('IT 203', 'Information Management', 3, 2, 1, 'core', 'CSD', 'published',
   'Introduces database concepts, data modeling, relational design and SQL.',
   'You learn how to design databases and use SQL to store and find information.', array['Database design', 'SQL']),
  ('IT 204', 'Platform Technologies', 3, 2, 1, 'major', 'CSD', 'published',
   'Covers operating systems, computer architecture and the platforms that run applications.',
   'You learn what operating systems do and how hardware and software work together.', array['Operating systems', 'Troubleshooting']),
  ('IT 205', 'Networking 1', 3, 2, 1, 'major', 'CSD', 'published',
   'Introduces network models, media, addressing, switching and routing fundamentals.',
   'You learn how computers connect and share information, and set up a small network.', array['Networking', 'Network configuration']),
  ('IT 206', 'Web Systems and Technologies', 3, 2, 1, 'major', 'CSD', 'published',
   'Covers the design and development of websites and web applications using HTML, CSS, JavaScript and server-side tools.',
   'You build real websites and learn how web pages talk to servers and databases.', array['Web development', 'JavaScript', 'Responsive design']),
  ('IT 207', 'Advanced Database Systems', 3, 2, 1, 'major', 'CSD', 'published',
   'Covers advanced SQL, transactions, stored procedures, indexing and database administration.',
   'You go deeper into databases: faster queries, safer data and many users at once.', array['SQL', 'Database administration']),
  ('IT 208', 'Quantitative Methods', 3, 3, 0, 'core', 'CSD', 'published',
   'Applies statistics, modeling and simulation techniques to support decision-making in IT.',
   'You use statistics and simple models to make decisions based on data.', array['Statistics', 'Data analysis']),
  ('IT 301', 'Networking 2', 3, 2, 1, 'major', 'CSD', 'published',
   'Covers routing protocols, wide area networks, network services and basic network security.',
   'You configure routers and network services like the ones schools and offices rely on.', array['Network configuration', 'Network troubleshooting']),
  ('IT 302', 'Integrative Programming and Technologies', 3, 2, 1, 'major', 'CSD', 'published',
   'Covers system integration through APIs, data formats, middleware and scripting.',
   'You learn how different apps share data and work together through APIs.', array['API integration', 'Scripting']),
  ('IT 303', 'Systems Integration and Architecture', 3, 2, 1, 'major', 'CSD', 'published',
   'Covers enterprise architecture, systems integration, and project and procurement concerns in IT.',
   'You learn how organizations plan and connect many systems into one working whole.', array['Systems thinking', 'Project planning']),
  ('IT 304', 'Information Assurance and Security 1', 3, 2, 1, 'major', 'CSD', 'published',
   'Introduces security principles, threats, risk management, cryptography and security policies.',
   'You learn how to protect computers and data from attacks and mistakes.', array['Security awareness', 'Risk assessment']),
  ('IT 305', 'Information Assurance and Security 2', 3, 2, 1, 'major', 'CSD', 'published',
   'Covers security operations, incident response, auditing and compliance, including data privacy requirements.',
   'You practice responding to security incidents and keeping systems compliant with privacy laws.', array['Incident response', 'Data privacy compliance']),
  ('IT 306', 'Application Development and Emerging Technologies', 3, 2, 1, 'major', 'CSD', 'published',
   'Covers modern application development frameworks and emerging technologies such as cloud and mobile platforms.',
   'You build apps with current tools and explore new technologies used in industry.', array['Application development', 'Cloud basics']),
  ('IT 307', 'Social and Professional Issues', 3, 3, 0, 'major', 'CSD', 'published',
   'Discusses ethical, legal and professional issues in computing, including intellectual property and data privacy.',
   'You discuss the rules and responsibilities that come with IT work, like privacy and copyright.', array['Professional ethics']),
  ('IT 308', 'Capstone Project and Research 1', 3, 3, 0, 'major', 'CSD', 'published',
   'Guides students in identifying a problem, reviewing related systems and proposing an IT solution.',
   'With your team, you choose a real problem and plan a system that can solve it.', array['Research', 'Technical writing', 'Teamwork']),
  ('IT 309', 'Practicum (486 hours)', 6, null, null, 'practicum', 'CSD', 'published',
   'Supervised work immersion in an IT-related workplace for at least 486 hours.',
   'You work in a real company or office and apply what you learned, guided by a supervisor.', array['Workplace professionalism', 'Applied IT skills']),
  ('IT 401', 'Capstone Project and Research 2', 3, 3, 0, 'major', 'CSD', 'published',
   'Completion, testing, documentation and final defense of the capstone project.',
   'You finish your team''s system, test it with real users and present it.', array['Software development', 'Presentation']),
  ('IT 402', 'Systems Administration and Maintenance', 3, 2, 1, 'major', 'CSD', 'published',
   'Covers installing, configuring, maintaining and backing up servers and IT infrastructure.',
   'You learn to keep servers and systems running smoothly, updated and backed up.', array['Server administration', 'Backup and recovery']),
  ('IT 403', 'Seminar on IT Trends and Issues', 3, 3, 0, 'major', 'CSD', 'published',
   'Seminars, industry talks and field visits on current trends and careers in information technology.',
   'You attend talks and visits that show what IT work looks like today.', array['Career readiness']),
  ('IT 404', 'Technopreneurship', 3, 3, 0, 'major', 'CSD', 'published',
   'Applies entrepreneurship to technology products, from idea validation to a business model.',
   'You turn a tech idea into a business plan and learn how startups work.', array['Business planning', 'Pitching']),
  ('ITE 1', 'Event-Driven Programming', 3, 2, 1, 'elective', 'CSD', 'published',
   'Develops desktop applications that respond to user events in a visual development environment.',
   'You build programs with buttons, forms and menus that react when users click.', array['Desktop application development']),
  ('ITE 2', 'Mobile Application Development', 3, 2, 1, 'elective', 'CSD', 'published',
   'Covers the design and development of mobile applications for Android and cross-platform frameworks.',
   'You build apps for phones and test them on real devices.', array['Mobile development']),
  ('ITE 3', 'Cloud Computing Fundamentals', 3, 2, 1, 'elective', 'CSD', 'published',
   'Introduces cloud service models and deploying and managing applications on cloud platforms.',
   'You learn how apps run on cloud services and deploy one yourself.', array['Cloud deployment']),
  ('ITE 4', 'Data Analytics', 3, 2, 1, 'elective', 'CSD', 'published',
   'Covers collecting, cleaning, analyzing and visualizing data to support decisions.',
   'You turn raw data into charts and insights that help people decide.', array['Data visualization', 'Spreadsheets and SQL']),
  ('ITE 5', 'Game Development', 3, 2, 1, 'elective', 'CSD', 'published',
   'Introduces game design and development using a game engine.',
   'You design and build a simple video game.', array['Game design']),
  ('ITE 6', 'Multimedia Systems', 3, 2, 1, 'elective', 'CSD', 'published',
   'Covers the creation and integration of text, images, audio and video in multimedia applications.',
   'You create and combine images, sound and video into multimedia projects.', array['Multimedia production']),
  ('ITE 7', 'Fundamentals of Mobile Technology', 3, 2, 1, 'elective', 'CSD', 'published',
   'Introduces mobile platforms, the mobile web and basic mobile application concepts.',
   'You learn how mobile devices and apps work and build simple mobile pages.', array['Mobile web']),

  -- Business administration, financial management (BMD)
  ('ACC 101', 'Fundamentals of Accounting', 3, 3, 0, 'core', 'BMD', 'published',
   'Introduces the accounting cycle, journal entries, adjustments and basic financial statements of service and merchandising businesses.',
   'You learn how businesses record money coming in and going out, and prepare simple financial reports.', array['Bookkeeping', 'Attention to detail']),
  ('ACC 102', 'Financial Accounting and Reporting', 3, 3, 0, 'core', 'BMD', 'published',
   'Covers accounting for assets, liabilities and equity and the preparation of financial statements under Philippine Financial Reporting Standards.',
   'You prepare complete financial reports that show how healthy a business is.', array['Financial reporting']),
  ('ACC 201', 'Managerial Accounting', 3, 3, 0, 'core', 'BMD', 'published',
   'Covers cost behavior, budgeting, cost-volume-profit analysis and accounting information for management decisions.',
   'You use accounting numbers to help managers plan budgets and set prices.', array['Budgeting', 'Cost analysis']),
  ('BA 101', 'Basic Microeconomics', 3, 3, 0, 'core', 'BMD', 'published',
   'Introduces supply and demand, consumer behavior, production, costs and market structures.',
   'You learn why prices go up or down and how buyers and sellers make choices.', array['Economic reasoning']),
  ('BA 102', 'Good Governance and Social Responsibility', 3, 3, 0, 'core', 'BMD', 'published',
   'Covers corporate governance, business ethics and the social responsibilities of organizations.',
   'You learn what it means for a business to be honest, fair and good to its community.', array['Business ethics']),
  ('BA 201', 'Human Resource Management', 3, 3, 0, 'core', 'BMD', 'published',
   'Covers recruitment, selection, training, compensation and employee relations.',
   'You learn how organizations hire, train, pay and take care of their people.', array['People management']),
  ('BA 202', 'Marketing Management', 3, 3, 0, 'core', 'BMD', 'published',
   'Covers market research, consumer behavior, product, pricing, distribution and promotion strategies.',
   'You learn how businesses understand customers and promote what they sell.', array['Marketing', 'Market research']),
  ('BA 203', 'Operations Management and Total Quality Management', 3, 3, 0, 'core', 'BMD', 'published',
   'Covers the planning and control of production and service operations with quality management tools.',
   'You learn how businesses run day to day and keep the quality of their products high.', array['Process improvement']),
  ('BA 204', 'Business Law (Obligations and Contracts)', 3, 3, 0, 'core', 'BMD', 'published',
   'Covers the law on obligations and contracts under the Civil Code of the Philippines as applied to business.',
   'You learn the basic laws behind agreements and contracts in business.', array['Legal awareness']),
  ('BA 301', 'Income Taxation', 3, 3, 0, 'core', 'BMD', 'published',
   'Covers Philippine income tax rules for individuals and businesses, including computation and filing.',
   'You learn how income taxes work and how to compute them for people and businesses.', array['Tax computation']),
  ('BA 302', 'Business Research', 3, 3, 0, 'core', 'BMD', 'published',
   'Covers research design, data gathering and analysis methods for business problems.',
   'You learn how to study a business problem using surveys and data.', array['Research', 'Data analysis']),
  ('BA 303', 'International Business and Trade', 3, 3, 0, 'core', 'BMD', 'published',
   'Covers global trade, foreign exchange, international business environments and market entry strategies.',
   'You learn how businesses buy and sell across countries.', array['Global awareness']),
  ('BA 304', 'Feasibility Study', 3, 3, 0, 'core', 'BMD', 'published',
   'Guides students in preparing a feasibility study covering market, technical, management and financial aspects.',
   'You test whether a business idea can really work before money is spent on it.', array['Business planning', 'Financial projection']),
  ('BA 401', 'Strategic Management', 3, 3, 0, 'core', 'BMD', 'published',
   'Covers strategy formulation, implementation and evaluation through case analysis.',
   'You study company cases and plan long-term strategies for a business.', array['Strategic thinking']),
  ('BA 402', 'Thesis or Business Plan', 3, 3, 0, 'core', 'BMD', 'published',
   'Completion and defense of an undergraduate thesis or business plan in financial management.',
   'You complete a full research paper or business plan and defend it before a panel.', array['Research', 'Presentation']),
  ('BA 403', 'Practicum (600 hours)', 6, null, null, 'practicum', 'BMD', 'published',
   'Supervised work-integrated learning in a finance-related workplace for at least 600 hours.',
   'You work in a bank, cooperative or business office and apply what you have learned.', array['Workplace professionalism']),
  ('FM 201', 'Financial Management', 3, 3, 0, 'major', 'BMD', 'published',
   'Covers financial analysis, the time value of money, working capital, capital budgeting and financing decisions.',
   'You learn how businesses decide how to raise, spend and grow their money.', array['Financial analysis', 'Spreadsheets', 'Decision-making']),
  ('FM 202', 'Banking and Financial Institutions', 3, 3, 0, 'major', 'BMD', 'published',
   'Covers the Philippine financial system, banks, non-bank institutions and their regulation.',
   'You learn how banks and other financial institutions work and are regulated.', array['Banking operations']),
  ('FM 203', 'Monetary Policy and Central Banking', 3, 3, 0, 'major', 'BMD', 'published',
   'Covers money, interest rates, inflation and the role of the Bangko Sentral ng Pilipinas.',
   'You learn how the central bank manages money, interest rates and inflation.', array['Economic analysis']),
  ('FM 301', 'Investment and Portfolio Management', 3, 3, 0, 'major', 'BMD', 'published',
   'Covers securities, risk and return, valuation and portfolio construction.',
   'You learn how to invest in stocks and bonds and balance risk with return.', array['Investment analysis']),
  ('FM 302', 'Credit and Collection', 3, 3, 0, 'major', 'BMD', 'published',
   'Covers credit policies, credit evaluation and collection practices of businesses and financial institutions.',
   'You learn how lenders decide who can borrow and how loans are collected.', array['Credit evaluation']),
  ('FM 303', 'Financial Analysis and Reporting', 3, 3, 0, 'major', 'BMD', 'published',
   'Covers in-depth analysis of financial statements for performance evaluation and forecasting.',
   'You read financial reports closely to judge a company''s performance and predict its future.', array['Financial analysis', 'Forecasting']),
  ('FM 304', 'Capital Market', 3, 3, 0, 'major', 'BMD', 'published',
   'Covers the structure, instruments and regulation of capital markets, including the Philippine Stock Exchange.',
   'You learn how companies raise money from investors through stocks and bonds.', array['Market analysis']),
  ('FM 305', 'Treasury Management', 3, 3, 0, 'major', 'BMD', 'published',
   'Covers cash management, liquidity, funding and treasury risk in organizations.',
   'You learn how organizations manage cash so they can always pay their bills.', array['Cash management']),
  ('FM 401', 'Special Topics in Financial Management', 3, 3, 0, 'major', 'BMD', 'published',
   'Covers current issues such as financial technology, sustainable finance and risk management.',
   'You explore new topics in finance like digital payments and green investing.', array['Financial technology awareness']),
  ('FME 1', 'Personal Finance', 3, 3, 0, 'elective', 'BMD', 'published',
   'Covers budgeting, saving, credit, insurance and investing for individuals and families.',
   'You learn to manage your own money: budgeting, saving and avoiding bad debt.', array['Personal budgeting']),

  -- Operations management (BMD); drafts that are part of a curriculum in review
  ('OM 101', 'Production and Operations Management', 3, 3, 0, 'major', 'BMD', 'draft',
   'Introduces how organizations plan, run and improve the processes that produce goods and services.',
   'You learn how products and services are made and what makes an operation run well.', array['Operations planning']),
  ('OM 102', 'Quality Management', 3, 3, 0, 'major', 'BMD', 'draft',
   'Covers quality standards, tools for measuring and improving quality, and total quality management.',
   'You learn to measure quality and find ways to reduce mistakes and waste.', array['Quality control', 'Process improvement']),
  ('OM 103', 'Supply Chain Management', 3, 3, 0, 'major', 'BMD', 'draft',
   'Covers purchasing, suppliers, logistics and how goods move from their source to the customer.',
   'You learn how materials and products move from suppliers to customers.', array['Supply chain management']),
  ('OM 104', 'Inventory Management', 3, 3, 0, 'major', 'BMD', 'draft',
   'Covers inventory systems, demand forecasting and keeping the right amount of stock.',
   'You learn to keep enough stock without spending too much on it.', array['Inventory control', 'Forecasting']),

  -- Elementary education (TED)
  ('EDUC 101', 'The Child and Adolescent Learners and Learning Principles', 3, 3, 0, 'professional', 'TED', 'published',
   'Covers the development of learners from childhood to adolescence and the learning principles that guide teaching.',
   'You learn how children grow and learn, so you can teach in ways that fit them.', array['Understanding learners']),
  ('EDUC 102', 'The Teaching Profession', 3, 3, 0, 'professional', 'TED', 'published',
   'Introduces teaching as a profession, the roles and responsibilities of teachers, and the code of ethics for professional teachers.',
   'You learn what being a professional teacher means, including its rules and values.', array['Professional ethics']),
  ('EDUC 103', 'Facilitating Learner-Centered Teaching', 3, 3, 0, 'professional', 'TED', 'published',
   'Covers teaching approaches and strategies that place learners at the center of instruction.',
   'You learn teaching methods that get students actively involved in learning.', array['Lesson facilitation']),
  ('EDUC 104', 'Foundation of Special and Inclusive Education', 3, 3, 0, 'professional', 'TED', 'published',
   'Introduces learners with special needs and strategies for inclusive classrooms.',
   'You learn how to support learners with disabilities and different needs in a regular class.', array['Inclusive teaching']),
  ('EDUC 201', 'The Teacher and the Community, School Culture and Organizational Leadership', 3, 3, 0, 'professional', 'TED', 'published',
   'Covers the school as an organization, school culture, leadership and partnerships with the community.',
   'You learn how schools are run and how teachers work with parents and the community.', array['School-community partnership']),
  ('EDUC 202', 'Technology for Teaching and Learning 1', 3, 2, 1, 'professional', 'TED', 'published',
   'Covers the selection, design and use of technology and instructional materials for teaching.',
   'You learn to use technology and create materials that make lessons more engaging.', array['Educational technology']),
  ('EDUC 203', 'Assessment in Learning 1', 3, 3, 0, 'professional', 'TED', 'published',
   'Covers the principles of assessment and the construction of traditional assessment tools.',
   'You learn to write good tests and quizzes that fairly measure what students learned.', array['Test construction']),
  ('EDUC 204', 'The Teacher and the School Curriculum', 3, 3, 0, 'professional', 'TED', 'published',
   'Covers curriculum concepts, development, implementation and evaluation in Philippine basic education.',
   'You learn how school curricula are planned and how teachers put them into practice.', array['Curriculum planning']),
  ('EDUC 301', 'Assessment in Learning 2', 3, 3, 0, 'professional', 'TED', 'published',
   'Covers authentic and alternative assessment, rubrics, portfolios and grading.',
   'You learn to assess students through projects, performances and portfolios, not just tests.', array['Rubric design']),
  ('EDUC 302', 'Building and Enhancing New Literacies Across the Curriculum', 3, 3, 0, 'professional', 'TED', 'published',
   'Covers digital, media, financial, cultural and other new literacies and how to teach them.',
   'You learn modern literacies, like media and digital literacy, and how to teach them.', array['Digital literacy']),
  ('EDUC 401', 'Field Study 1', 3, null, null, 'practicum', 'TED', 'published',
   'Observation of teaching and learning in actual school settings.',
   'You visit real classrooms to observe how teachers and learners interact.', array['Classroom observation']),
  ('EDUC 402', 'Field Study 2', 3, null, null, 'practicum', 'TED', 'published',
   'Participation and teaching assistantship in actual classrooms under a cooperating teacher.',
   'You assist a real teacher and start helping run parts of the class.', array['Teaching assistance']),
  ('EDUC 403', 'Technology for Teaching and Learning in the Elementary Grades', 3, 2, 1, 'professional', 'TED', 'published',
   'Applies technology integration to the teaching of elementary subjects.',
   'You practice using technology to teach specific elementary subjects.', array['Technology integration']),
  ('EDUC 404', 'Teaching Internship', 6, null, null, 'practicum', 'TED', 'published',
   'Full-time supervised teaching in a cooperating elementary school.',
   'You teach real classes in an elementary school for a full semester, guided by a mentor teacher.', array['Classroom management', 'Lesson planning', 'Reflective practice']),
  ('BEED 201', 'Teaching Science in the Elementary Grades (Biology and Chemistry)', 3, 2, 1, 'major', 'TED', 'published',
   'Covers science content and teaching strategies for life science and chemistry topics in the elementary grades.',
   'You learn science topics like living things and matter, and how to teach them to children.', array['Science teaching']),
  ('BEED 202', 'Teaching Mathematics in the Primary Grades', 3, 3, 0, 'major', 'TED', 'published',
   'Covers mathematics content and teaching strategies for Grades 1 to 3.',
   'You learn to teach numbers, shapes and early math to young children with hands-on activities.', array['Math teaching', 'Material development']),
  ('BEED 203', 'Teaching Social Studies in the Elementary Grades', 3, 3, 0, 'major', 'TED', 'published',
   'Covers Philippine history, geography, government and culture content and teaching strategies for Araling Panlipunan.',
   'You learn Philippine history and society topics and engaging ways to teach them.', array['Social studies teaching']),
  ('BEED 204', 'Teaching English in the Elementary Grades (Language Arts)', 3, 3, 0, 'major', 'TED', 'published',
   'Covers listening, speaking, reading and writing instruction in English for elementary learners.',
   'You learn how to teach reading, writing and speaking in English to children.', array['Language teaching']),
  ('BEED 205', 'Content and Pedagogy for the Mother Tongue', 3, 3, 0, 'major', 'TED', 'published',
   'Covers mother tongue-based instruction and teaching strategies in the early grades.',
   'You learn to teach young learners using the language they speak at home.', array['Mother tongue instruction']),
  ('BEED 301', 'Teaching Science in the Elementary Grades (Physics, Earth and Space Science)', 3, 2, 1, 'major', 'TED', 'published',
   'Covers physics, earth and space science content and teaching strategies for the elementary grades.',
   'You learn topics like force, weather and the solar system, and how to teach them to children.', array['Science teaching']),
  ('BEED 302', 'Teaching Mathematics in the Intermediate Grades', 3, 3, 0, 'major', 'TED', 'published',
   'Covers mathematics content and teaching strategies for Grades 4 to 6.',
   'You learn to teach fractions, decimals, geometry and problem solving to older pupils.', array['Math teaching']),
  ('BEED 303', 'Edukasyon sa Pagpapakatao', 3, 3, 0, 'major', 'TED', 'published',
   'Covers values education content and strategies for teaching character and good conduct.',
   'You learn how to guide children in good values and respectful behavior.', array['Values education']),
  ('BEED 304', 'Teaching Multigrade Classes', 3, 3, 0, 'major', 'TED', 'published',
   'Covers planning and managing classes with learners from more than one grade level.',
   'You learn to teach classes where different grade levels share one room, common in rural schools.', array['Multigrade teaching']),
  ('BEED 305', 'Teaching Music in the Elementary Grades', 3, 3, 0, 'major', 'TED', 'published',
   'Covers music content and teaching strategies for elementary learners.',
   'You learn to teach songs, rhythm and basic music skills to children.', array['Music teaching']),
  ('BEED 306', 'Teaching Arts in the Elementary Grades', 3, 3, 0, 'major', 'TED', 'published',
   'Covers visual arts content and teaching strategies for elementary learners.',
   'You learn to guide children in drawing, painting and crafts.', array['Arts teaching']),
  ('BEED 307', 'Teaching Physical Education and Health in the Elementary Grades', 3, 3, 0, 'major', 'TED', 'published',
   'Covers physical education and health content and teaching strategies for elementary learners.',
   'You learn to teach games, fitness and healthy habits to children.', array['PE and health teaching']),
  ('BEED 308', 'Research in Education', 3, 3, 0, 'major', 'TED', 'published',
   'Covers educational research methods and the preparation of a research proposal or action research.',
   'You learn how teachers study classroom problems and find solutions through research.', array['Action research']),
  ('BEED 401', 'Teaching English in the Elementary Grades through Literature', 3, 3, 0, 'major', 'TED', 'published',
   'Covers the use of children''s literature in developing language and literacy.',
   'You use stories and poems to help children enjoy reading and improve their English.', array['Literature-based teaching'])
) as v(code, name, units, lec, lab, cat, dept, status, descr, simple, skills);

-- Richer detail for a few subjects, to show what a complete subject page looks like.
update public.subjects set
  learning_outcomes = array['Explain how patterns and numbers appear in nature and daily life', 'Use data to describe, compare and predict', 'Apply logic to check whether an argument is valid', 'Solve practical problems involving money, measurement and data'],
  activities = array['Problem-solving workshops', 'Data-gathering mini project', 'Group presentations'],
  sample_projects = array['Survey of classmates'' study habits, with charts and analysis', 'Budget plan for a class event']
 where subject_code = 'GEC 4';
update public.subjects set
  learning_outcomes = array['Write algorithms and flowcharts for simple problems', 'Use variables, conditions and loops correctly', 'Break a problem into functions', 'Test and debug small programs'],
  activities = array['Weekly programming laboratory exercises', 'Pair programming sessions', 'Short coding quizzes'],
  sample_projects = array['Grade calculator', 'Simple inventory list for a sari-sari store', 'Number guessing game']
 where subject_code = 'IT 102';
update public.subjects set
  learning_outcomes = array['Build responsive pages with HTML and CSS', 'Add interactivity with JavaScript', 'Connect a web page to a database through a server', 'Apply basic web security practices'],
  activities = array['Weekly web laboratory exercises', 'Group website project', 'Code reviews with classmates'],
  sample_projects = array['Personal portfolio website', 'Online reservation form for a campus office', 'Simple product catalog with search']
 where subject_code = 'IT 206';
update public.subjects set
  learning_outcomes = array['Identify a real problem that IT can address', 'Review existing studies and systems', 'Write and defend a project proposal'],
  activities = array['Proposal writing', 'Consultations with an adviser', 'Proposal defense'],
  sample_projects = array['Queueing system for a campus office', 'Inventory system for a local cooperative']
 where subject_code = 'IT 308';
update public.subjects set
  learning_outcomes = array['Analyze financial statements using ratios', 'Apply the time value of money to business decisions', 'Evaluate investment projects with capital budgeting tools', 'Recommend ways to manage working capital'],
  activities = array['Problem sets based on real financial statements', 'Group case analysis', 'Spreadsheet laboratory sessions'],
  sample_projects = array['Financial health report of a local business', 'Capital budgeting analysis for a small expansion']
 where subject_code = 'FM 201';
update public.subjects set
  learning_outcomes = array['Explain key math concepts for Grades 1 to 3', 'Use manipulatives and real objects to teach math', 'Plan math lessons that match how young children learn'],
  activities = array['Making hands-on math materials', 'Micro-teaching', 'Lesson planning workshops'],
  sample_projects = array['Math learning kit made from local materials', 'Lesson plan series on place value']
 where subject_code = 'BEED 202';
update public.subjects set
  learning_outcomes = array['Plan and deliver lessons for elementary learners', 'Manage a classroom and respond to learner behavior', 'Assess learners and reflect on your own teaching', 'Work professionally with mentors, parents and colleagues'],
  activities = array['Daily classroom teaching under a cooperating teacher', 'Lesson plan reviews', 'Demonstration teaching', 'Reflection journal'],
  sample_projects = array['Teaching portfolio', 'Action research on a classroom concern']
 where subject_code = 'EDUC 404';

-- -----------------------------------------------------------------------------
-- Programs
-- -----------------------------------------------------------------------------
insert into public.programs (department_id, program_code, program_name, status, published_at, duration_years,
                             overview, objectives, educational_focus, career_overview, skills,
                             admission_requirements, is_sample)
select (select d.id from public.departments d where d.code = v.dept), v.code, v.name, v.status,
       case when v.status = 'active' then now() end, 4,
       v.overview, v.objectives, v.focus, v.careers, v.skills,
       'Sample text — confirm the current requirements with the Admission Office. Applicants are commonly asked for a Grade 12 report card (SF9), a PSA birth certificate, a certificate of good moral character and recent ID photos.',
       true
from (values
  ('CSD', 'BSIT', 'Bachelor of Science in Information Technology', 'active',
   'Sample overview. The BS Information Technology program prepares students to design, build, secure and maintain the computer systems, networks, databases and applications that help organizations and communities work better.',
   array['Apply programming, networking and database skills to solve real problems', 'Design user-friendly and secure information systems', 'Work in teams on IT projects from planning to deployment', 'Practice ethical and responsible use of technology, including data privacy'],
   'Hands-on computing: programming, web and mobile development, networking, databases and information security, ending with a capstone project and an industry practicum.',
   'Graduates can work as software and web developers, network and systems administrators, IT support specialists, and database or security analysts in companies, schools and government offices.',
   array['Programming', 'Web development', 'Networking', 'Database management', 'Information security', 'Teamwork']),
  ('BMD', 'BSBA-FM', 'Bachelor of Science in Business Administration major in Financial Management', 'active',
   'Sample overview. The BSBA Financial Management program develops the skills to manage money for businesses and institutions: analyzing financial statements, planning budgets, evaluating investments and understanding banks and markets.',
   array['Analyze financial statements and business performance', 'Make sound financing and investment decisions', 'Understand the Philippine financial system and its regulations', 'Prepare business plans and feasibility studies'],
   'Business fundamentals plus finance: accounting, financial management, banking, investments, credit and treasury, ending with a thesis or business plan and a practicum.',
   'Graduates can work as financial analysts, bank and loan officers, credit and collection officers and budget officers, or start their own businesses.',
   array['Financial analysis', 'Budgeting', 'Accounting', 'Business communication', 'Decision-making']),
  ('TED', 'BEEd', 'Bachelor of Elementary Education', 'active',
   'Sample overview. The Bachelor of Elementary Education program prepares future teachers for Grades 1 to 6, combining knowledge of how children learn with the content and methods for teaching the core elementary subjects.',
   array['Understand how elementary learners grow and learn', 'Plan, deliver and assess lessons in the core elementary subjects', 'Create inclusive and supportive classrooms', 'Practice the professional and ethical standards of teachers'],
   'Child development, teaching methods for elementary subjects, assessment, and classroom experience through field study and a full-semester teaching internship.',
   'Graduates may take the Licensure Examination for Teachers (LET) to teach in public or private elementary schools. Other paths include tutoring, learning support and educational content development.',
   array['Lesson planning', 'Classroom management', 'Communication', 'Patience and empathy', 'Assessment']),
  ('BMD', 'BSBA-OM', 'Bachelor of Science in Business Administration major in Operations Management', 'active',
   'Sample overview. The BSBA Operations Management program prepares students to run the work that turns people, materials and money into goods and services: planning production, keeping quality high, managing inventory and the supply chain, and finding better ways to work.',
   array['Plan and control the production of goods and services', 'Manage quality, inventory and the supply chain', 'Use data to improve processes and productivity', 'Lead teams and work safely and ethically in operations'],
   'Business fundamentals plus operations: production and operations management, quality management, supply chain and logistics, and inventory management.',
   'Graduates can work as operations supervisors, supply chain and logistics coordinators, quality assurance officers and inventory controllers, or start their own businesses.',
   array['Process improvement', 'Quality management', 'Supply chain management', 'Inventory control', 'Problem-solving']),
  ('TED', 'BSEd-ENG', 'Bachelor of Secondary Education major in English', 'draft',
   'Sample draft. Prepares future high school English teachers in language, literature and teaching methods.',
   array['Teach English language and literature in junior and senior high school', 'Design lessons that build reading, writing and speaking skills'],
   'English language, linguistics, literature and teaching methods for secondary schools.',
   'Graduates may take the Licensure Examination for Teachers (LET) to teach English in high school.',
   array['Language teaching', 'Literary analysis', 'Communication'])
) as v(dept, code, name, status, overview, objectives, focus, careers, skills);

-- -----------------------------------------------------------------------------
-- Curriculum versions
-- -----------------------------------------------------------------------------
insert into public.curriculum_versions (program_id, version_name, effective_school_year, notes, status,
                                        submitted_at, approved_at, published_at, archived_at, is_sample)
select (select p.id from public.programs p where p.program_code = v.prog), v.name, v.sy,
       'Sample curriculum for demonstration only. It is not the official curriculum of this program.',
       v.status, v.submitted_at, v.approved_at, v.published_at, v.archived_at, true
from (values
  ('BSIT', 'BSIT Curriculum 2018', '2018-2019', 'archived', now() - interval '730 days', now() - interval '730 days', now() - interval '730 days', now()),
  ('BSIT', 'BSIT Curriculum 2023', '2023-2024', 'published', now(), now(), now(), null),
  ('BSBA-FM', 'BSBA-FM Curriculum 2023', '2023-2024', 'published', now(), now(), now(), null),
  ('BEEd', 'BEEd Curriculum 2023', '2023-2024', 'published', now(), now(), now(), null),
  ('BSBA-OM', 'BSBA-OM Curriculum 2026', '2026-2027', 'submitted', now() - interval '2 days', null, null, null)
) as v(prog, name, sy, status, submitted_at, approved_at, published_at, archived_at);

-- -----------------------------------------------------------------------------
-- Subjects per term (array order = display order)
-- -----------------------------------------------------------------------------
insert into public.curriculum_subjects (curriculum_version_id, subject_id, year_level, semester, subject_category, display_order)
select (select cv.id from public.curriculum_versions cv where cv.version_name = t.ver),
       (select s.id from public.subjects s where s.subject_code = c.code),
       t.yr, t.sem,
       (select s.category from public.subjects s where s.subject_code = c.code),
       c.ord
from (values
  ('BSIT Curriculum 2023', 1, 'first',  array['GEC 1', 'GEC 4', 'GEC 5', 'IT 101', 'IT 102', 'PATHFIT 1', 'NSTP 1']),
  ('BSIT Curriculum 2023', 1, 'second', array['GEC 2', 'GEC 6', 'GEE 1', 'IT 103', 'IT 104', 'IT 105', 'PATHFIT 2', 'NSTP 2']),
  ('BSIT Curriculum 2023', 2, 'first',  array['GEC 3', 'GEC 7', 'IT 201', 'IT 202', 'IT 203', 'IT 204', 'PATHFIT 3']),
  ('BSIT Curriculum 2023', 2, 'second', array['GEC 8', 'RIZAL', 'IT 205', 'IT 206', 'IT 207', 'IT 208', 'PATHFIT 4']),
  ('BSIT Curriculum 2023', 3, 'first',  array['GEE 2', 'IT 301', 'IT 302', 'IT 303', 'IT 304', 'ITE 1']),
  ('BSIT Curriculum 2023', 3, 'second', array['GEE 3', 'IT 305', 'IT 306', 'IT 307', 'IT 308', 'ITE 2']),
  ('BSIT Curriculum 2023', 3, 'summer', array['IT 309']),
  ('BSIT Curriculum 2023', 4, 'first',  array['IT 401', 'IT 402', 'ITE 3', 'ITE 4']),
  ('BSIT Curriculum 2023', 4, 'second', array['IT 403', 'IT 404', 'ITE 5']),

  ('BSIT Curriculum 2018', 1, 'first',  array['GEC 1', 'GEC 4', 'GEC 5', 'IT 101', 'IT 102', 'PATHFIT 1', 'NSTP 1']),
  ('BSIT Curriculum 2018', 1, 'second', array['GEC 2', 'GEC 6', 'GEE 1', 'IT 103', 'IT 104', 'IT 105', 'PATHFIT 2', 'NSTP 2']),
  ('BSIT Curriculum 2018', 2, 'first',  array['GEC 3', 'GEC 7', 'IT 201', 'IT 202', 'IT 203', 'IT 204', 'PATHFIT 3']),
  ('BSIT Curriculum 2018', 2, 'second', array['GEC 8', 'RIZAL', 'IT 205', 'IT 206', 'IT 207', 'IT 208', 'PATHFIT 4']),
  ('BSIT Curriculum 2018', 3, 'first',  array['GEE 2', 'IT 301', 'IT 302', 'IT 303', 'IT 304', 'ITE 1']),
  ('BSIT Curriculum 2018', 3, 'second', array['GEE 3', 'IT 305', 'IT 306', 'IT 307', 'IT 308', 'ITE 6']),
  ('BSIT Curriculum 2018', 4, 'first',  array['IT 401', 'IT 402', 'ITE 4', 'ITE 7']),
  ('BSIT Curriculum 2018', 4, 'second', array['IT 403', 'IT 404', 'IT 309']),

  ('BSBA-FM Curriculum 2023', 1, 'first',  array['GEC 1', 'GEC 4', 'GEC 5', 'BA 101', 'ACC 101', 'PATHFIT 1', 'NSTP 1']),
  ('BSBA-FM Curriculum 2023', 1, 'second', array['GEC 2', 'GEC 6', 'GEE 2', 'BA 102', 'ACC 102', 'PATHFIT 2', 'NSTP 2']),
  ('BSBA-FM Curriculum 2023', 2, 'first',  array['GEC 3', 'GEC 7', 'BA 201', 'BA 202', 'FM 201', 'ACC 201', 'PATHFIT 3']),
  ('BSBA-FM Curriculum 2023', 2, 'second', array['GEC 8', 'RIZAL', 'BA 203', 'BA 204', 'FM 202', 'FM 203', 'PATHFIT 4']),
  ('BSBA-FM Curriculum 2023', 3, 'first',  array['GEE 1', 'GEE 3', 'FM 301', 'FM 302', 'BA 301', 'BA 302']),
  ('BSBA-FM Curriculum 2023', 3, 'second', array['FM 303', 'FM 304', 'FM 305', 'BA 303', 'BA 304']),
  ('BSBA-FM Curriculum 2023', 4, 'first',  array['BA 401', 'FM 401', 'FME 1', 'BA 402']),
  ('BSBA-FM Curriculum 2023', 4, 'second', array['BA 403']),

  ('BEEd Curriculum 2023', 1, 'first',  array['GEC 1', 'GEC 4', 'GEC 5', 'EDUC 101', 'EDUC 102', 'PATHFIT 1', 'NSTP 1']),
  ('BEEd Curriculum 2023', 1, 'second', array['GEC 2', 'GEC 6', 'GEC 7', 'EDUC 103', 'EDUC 104', 'PATHFIT 2', 'NSTP 2']),
  ('BEEd Curriculum 2023', 2, 'first',  array['GEC 3', 'GEC 8', 'EDUC 201', 'EDUC 202', 'BEED 201', 'BEED 202', 'PATHFIT 3']),
  ('BEEd Curriculum 2023', 2, 'second', array['RIZAL', 'EDUC 203', 'EDUC 204', 'BEED 203', 'BEED 204', 'BEED 205', 'PATHFIT 4']),
  ('BEEd Curriculum 2023', 3, 'first',  array['GEE 1', 'EDUC 301', 'EDUC 302', 'BEED 301', 'BEED 302', 'BEED 303']),
  ('BEEd Curriculum 2023', 3, 'second', array['GEE 3', 'BEED 304', 'BEED 305', 'BEED 306', 'BEED 307', 'BEED 308']),
  ('BEEd Curriculum 2023', 4, 'first',  array['EDUC 401', 'EDUC 402', 'EDUC 403', 'BEED 401']),
  ('BEEd Curriculum 2023', 4, 'second', array['EDUC 404']),

  ('BSBA-OM Curriculum 2026', 1, 'first',  array['GEC 1', 'GEC 4', 'GEC 5', 'OM 101', 'OM 102', 'PATHFIT 1', 'NSTP 1']),
  ('BSBA-OM Curriculum 2026', 1, 'second', array['GEC 2', 'GEC 6', 'OM 103', 'OM 104', 'PATHFIT 2', 'NSTP 2'])
) as t(ver, yr, sem, codes)
cross join lateral unnest(t.codes) with ordinality as c(code, ord);

-- -----------------------------------------------------------------------------
-- Prerequisites (validated by the database: a prerequisite must come earlier)
-- -----------------------------------------------------------------------------
insert into public.subject_prerequisites (curriculum_subject_id, prerequisite_subject_id, requisite_type)
select (select cs.id
          from public.curriculum_subjects cs
          join public.curriculum_versions cv on cv.id = cs.curriculum_version_id
          join public.subjects s on s.id = cs.subject_id
         where cv.version_name = r.ver and s.subject_code = r.code),
       (select s.id from public.subjects s where s.subject_code = r.req),
       'prerequisite'
from (
  select * from (values
    ('BSIT Curriculum 2023', 'IT 103', 'IT 102'), ('BSIT Curriculum 2023', 'IT 105', 'IT 101'),
    ('BSIT Curriculum 2023', 'IT 201', 'IT 103'), ('BSIT Curriculum 2023', 'IT 202', 'IT 103'),
    ('BSIT Curriculum 2023', 'IT 203', 'IT 103'), ('BSIT Curriculum 2023', 'IT 204', 'IT 101'),
    ('BSIT Curriculum 2023', 'IT 205', 'IT 204'), ('BSIT Curriculum 2023', 'IT 206', 'IT 202'),
    ('BSIT Curriculum 2023', 'IT 207', 'IT 203'), ('BSIT Curriculum 2023', 'IT 208', 'IT 104'),
    ('BSIT Curriculum 2023', 'IT 301', 'IT 205'), ('BSIT Curriculum 2023', 'IT 302', 'IT 206'),
    ('BSIT Curriculum 2023', 'IT 303', 'IT 207'), ('BSIT Curriculum 2023', 'IT 304', 'IT 205'),
    ('BSIT Curriculum 2023', 'ITE 1', 'IT 202'),  ('BSIT Curriculum 2023', 'IT 305', 'IT 304'),
    ('BSIT Curriculum 2023', 'IT 306', 'IT 302'), ('BSIT Curriculum 2023', 'IT 308', 'IT 303'),
    ('BSIT Curriculum 2023', 'ITE 2', 'IT 202'),  ('BSIT Curriculum 2023', 'IT 309', 'IT 308'),
    ('BSIT Curriculum 2023', 'IT 401', 'IT 308'), ('BSIT Curriculum 2023', 'IT 402', 'IT 301'),
    ('BSIT Curriculum 2023', 'ITE 3', 'IT 301'),  ('BSIT Curriculum 2023', 'ITE 4', 'IT 208'),
    ('BSIT Curriculum 2023', 'ITE 5', 'IT 202'),  ('BSIT Curriculum 2023', 'IT 404', 'GEE 2'),

    ('BSBA-FM Curriculum 2023', 'ACC 102', 'ACC 101'), ('BSBA-FM Curriculum 2023', 'FM 201', 'ACC 102'),
    ('BSBA-FM Curriculum 2023', 'ACC 201', 'ACC 102'), ('BSBA-FM Curriculum 2023', 'BA 202', 'BA 101'),
    ('BSBA-FM Curriculum 2023', 'FM 202', 'FM 201'),   ('BSBA-FM Curriculum 2023', 'FM 203', 'BA 101'),
    ('BSBA-FM Curriculum 2023', 'FM 301', 'FM 202'),   ('BSBA-FM Curriculum 2023', 'FM 302', 'FM 201'),
    ('BSBA-FM Curriculum 2023', 'BA 301', 'ACC 102'),  ('BSBA-FM Curriculum 2023', 'BA 302', 'GEC 4'),
    ('BSBA-FM Curriculum 2023', 'FM 303', 'FM 201'),   ('BSBA-FM Curriculum 2023', 'FM 303', 'ACC 201'),
    ('BSBA-FM Curriculum 2023', 'FM 304', 'FM 301'),   ('BSBA-FM Curriculum 2023', 'FM 305', 'FM 201'),
    ('BSBA-FM Curriculum 2023', 'BA 304', 'BA 302'),   ('BSBA-FM Curriculum 2023', 'BA 401', 'BA 202'),
    ('BSBA-FM Curriculum 2023', 'BA 401', 'BA 203'),   ('BSBA-FM Curriculum 2023', 'FM 401', 'FM 303'),
    ('BSBA-FM Curriculum 2023', 'BA 402', 'BA 304'),   ('BSBA-FM Curriculum 2023', 'BA 403', 'BA 401'),

    ('BEEd Curriculum 2023', 'EDUC 103', 'EDUC 101'), ('BEEd Curriculum 2023', 'EDUC 201', 'EDUC 102'),
    ('BEEd Curriculum 2023', 'EDUC 202', 'EDUC 103'), ('BEEd Curriculum 2023', 'BEED 202', 'GEC 4'),
    ('BEEd Curriculum 2023', 'EDUC 203', 'EDUC 103'), ('BEEd Curriculum 2023', 'EDUC 204', 'EDUC 201'),
    ('BEEd Curriculum 2023', 'BEED 204', 'GEC 5'),    ('BEEd Curriculum 2023', 'EDUC 301', 'EDUC 203'),
    ('BEEd Curriculum 2023', 'BEED 301', 'BEED 201'), ('BEEd Curriculum 2023', 'BEED 302', 'BEED 202'),
    ('BEEd Curriculum 2023', 'BEED 304', 'EDUC 204'), ('BEEd Curriculum 2023', 'BEED 308', 'EDUC 301'),
    ('BEEd Curriculum 2023', 'EDUC 401', 'EDUC 301'), ('BEEd Curriculum 2023', 'EDUC 403', 'EDUC 202'),
    ('BEEd Curriculum 2023', 'BEED 401', 'BEED 204'), ('BEEd Curriculum 2023', 'EDUC 404', 'EDUC 401'),
    ('BEEd Curriculum 2023', 'EDUC 404', 'EDUC 402'),

    ('BSBA-OM Curriculum 2026', 'OM 103', 'OM 101'), ('BSBA-OM Curriculum 2026', 'OM 104', 'GEC 4'),
    ('BSBA-OM Curriculum 2026', 'PATHFIT 2', 'PATHFIT 1'), ('BSBA-OM Curriculum 2026', 'NSTP 2', 'NSTP 1')
  ) as explicit_pairs(ver, code, req)
  union all
  select v.ver, ch.code, ch.req
    from (values ('BSIT Curriculum 2023'), ('BSBA-FM Curriculum 2023'), ('BEEd Curriculum 2023')) as v(ver)
   cross join (values ('PATHFIT 2', 'PATHFIT 1'), ('PATHFIT 3', 'PATHFIT 2'), ('PATHFIT 4', 'PATHFIT 3'), ('NSTP 2', 'NSTP 1')) as ch(code, req)
) as r(ver, code, req);

-- Field Study 2 is taken together with Field Study 1.
insert into public.subject_prerequisites (curriculum_subject_id, prerequisite_subject_id, requisite_type)
select cs.id, (select s.id from public.subjects s where s.subject_code = 'EDUC 401'), 'corequisite'
  from public.curriculum_subjects cs
  join public.curriculum_versions cv on cv.id = cs.curriculum_version_id
  join public.subjects s on s.id = cs.subject_id
 where cv.version_name = 'BEEd Curriculum 2023' and s.subject_code = 'EDUC 402';

-- The older BSIT version shares most requisites with the current one.
insert into public.subject_prerequisites (curriculum_subject_id, prerequisite_subject_id, requisite_type)
select old_cs.id, sp.prerequisite_subject_id, sp.requisite_type
  from public.subject_prerequisites sp
  join public.curriculum_subjects cur_cs on cur_cs.id = sp.curriculum_subject_id
  join public.curriculum_versions cur on cur.id = cur_cs.curriculum_version_id and cur.version_name = 'BSIT Curriculum 2023'
  join public.curriculum_versions old on old.version_name = 'BSIT Curriculum 2018'
  join public.curriculum_subjects old_cs on old_cs.curriculum_version_id = old.id and old_cs.subject_id = cur_cs.subject_id
 where exists (select 1 from public.curriculum_subjects x
                where x.curriculum_version_id = old.id and x.subject_id = sp.prerequisite_subject_id);

insert into public.subject_prerequisites (curriculum_subject_id, prerequisite_subject_id, requisite_type)
select cs.id, (select s.id from public.subjects s where s.subject_code = 'IT 202'), 'prerequisite'
  from public.curriculum_subjects cs
  join public.curriculum_versions cv on cv.id = cs.curriculum_version_id
  join public.subjects s on s.id = cs.subject_id
 where cv.version_name = 'BSIT Curriculum 2018' and s.subject_code in ('ITE 6', 'ITE 7');

-- -----------------------------------------------------------------------------
-- Career pathways
-- -----------------------------------------------------------------------------
insert into public.career_pathways (program_id, display_order, career_title, description, required_skills, industry,
                                    workplace_examples, is_regulated, regulation_note, status, published_at, is_sample)
select (select p.id from public.programs p where p.program_code = v.prog), v.ord, v.title, v.descr, v.skills, v.industry,
       v.places, v.regulation_note is not null, v.regulation_note, 'published', now(), true
from (values
  ('BSIT', 1, 'Software Developer', 'Designs, writes and tests software applications for businesses and organizations.',
   array['Programming', 'Problem solving', 'Teamwork'], 'Information technology', array['Software companies', 'IT departments of businesses', 'Government offices'], null),
  ('BSIT', 2, 'Web Developer', 'Builds and maintains websites and web applications.',
   array['HTML, CSS and JavaScript', 'Databases', 'Interface design'], 'Information technology', array['Web agencies', 'Online businesses', 'Freelance projects'], null),
  ('BSIT', 3, 'Network Administrator', 'Sets up, maintains and secures computer networks.',
   array['Networking', 'Troubleshooting', 'Security'], 'Information technology', array['Schools and universities', 'Banks', 'Internet service providers'], null),
  ('BSIT', 4, 'IT Support Specialist', 'Helps users solve hardware, software and network problems.',
   array['Troubleshooting', 'Customer service', 'Operating systems'], 'Information technology', array['Offices', 'Hospitals', 'Business process outsourcing companies'], null),
  ('BSIT', 5, 'Database Administrator', 'Designs, maintains and protects databases.',
   array['SQL', 'Database design', 'Backup and recovery'], 'Information technology', array['Banks', 'Hospitals', 'Government agencies'], null),
  ('BSIT', 6, 'Cybersecurity Analyst', 'Monitors systems and protects data from threats.',
   array['Security', 'Risk assessment', 'Attention to detail'], 'Information technology', array['Banks', 'IT security firms', 'Government agencies'], null),
  ('BSBA-FM', 1, 'Financial Analyst', 'Studies financial data to guide business and investment decisions.',
   array['Financial analysis', 'Spreadsheets', 'Communication'], 'Finance', array['Corporations', 'Investment firms', 'Consulting firms'], null),
  ('BSBA-FM', 2, 'Bank Officer', 'Handles bank operations, accounts, loans and customer service.',
   array['Customer service', 'Banking operations', 'Attention to detail'], 'Banking', array['Commercial and rural banks', 'Cooperatives'], null),
  ('BSBA-FM', 3, 'Credit and Collection Officer', 'Evaluates loan applications and manages collections.',
   array['Credit evaluation', 'Negotiation', 'Record keeping'], 'Finance', array['Banks', 'Lending companies', 'Appliance and motor dealers'], null),
  ('BSBA-FM', 4, 'Budget Officer', 'Prepares and monitors the budget of an organization.',
   array['Budgeting', 'Accounting', 'Reporting'], 'Public and private sector', array['Local government units', 'Schools', 'Companies'], null),
  ('BSBA-FM', 5, 'Entrepreneur', 'Starts and manages a business.',
   array['Business planning', 'Financial management', 'Leadership'], 'Various industries', array['Own business', 'Family business', 'Cooperatives'], null),
  ('BEEd', 1, 'Elementary School Teacher', 'Teaches and guides pupils in Grades 1 to 6.',
   array['Lesson planning', 'Classroom management', 'Communication'], 'Education', array['Public elementary schools', 'Private schools'],
   'Teaching in Philippine schools requires a professional license. Graduates must pass the Licensure Examination for Teachers (LET) given by the Professional Regulation Commission (PRC) under Republic Act No. 7836.'),
  ('BEEd', 2, 'Tutor or Learning Support Specialist', 'Helps learners catch up or advance through individual or small-group sessions.',
   array['Patience', 'Communication', 'Subject knowledge'], 'Education', array['Learning centers', 'Online tutoring platforms', 'Schools'], null),
  ('BEEd', 3, 'Educational Content Developer', 'Creates lessons, modules and learning materials.',
   array['Writing', 'Curriculum knowledge', 'Creativity'], 'Education and publishing', array['Publishers', 'Education technology companies', 'Schools'], null),
  ('BEEd', 4, 'Training and Development Specialist', 'Plans and delivers training programs for employees.',
   array['Facilitation', 'Program design', 'Communication'], 'Human resources', array['Companies', 'Government agencies', 'Non-government organizations'], null),
  ('BSBA-OM', 1, 'Operations Supervisor', 'Oversees daily operations, staff and schedules so work gets done on time.',
   array['Leadership', 'Scheduling', 'Problem-solving'], 'Various industries', array['Factories', 'Retail chains', 'Service companies'], null),
  ('BSBA-OM', 2, 'Supply Chain and Logistics Coordinator', 'Plans purchasing, deliveries and warehouse work.',
   array['Supply chain management', 'Coordination', 'Attention to detail'], 'Logistics', array['Logistics companies', 'Distributors', 'Manufacturers'], null),
  ('BSBA-OM', 3, 'Quality Assurance Officer', 'Checks that products and services meet quality standards.',
   array['Quality control', 'Attention to detail', 'Reporting'], 'Manufacturing and services', array['Food processing plants', 'Factories', 'Hotels and restaurants'], null)
) as v(prog, ord, title, descr, skills, industry, places, regulation_note);

-- -----------------------------------------------------------------------------
-- Interest assessment (generic questions; not marked sample). Loaded only when
-- no questions exist yet, so administrators' own questions are never mixed in.
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from public.assessment_questions) then
    raise notice 'Assessment questions already exist; skipping the sample assessment.';
    return;
  end if;

  insert into public.interest_categories (slug, name, description, display_order)
  values
    ('technology', 'Technology and Computing', 'Enjoys computers, gadgets and apps, and solving problems with technology.', 1),
    ('business', 'Business and Entrepreneurship', 'Enjoys selling, leading, planning and starting ventures.', 2),
    ('finance', 'Finance and Numbers', 'Enjoys working with numbers, budgets and money matters.', 3),
    ('communication_admin', 'Communication and Office Work', 'Enjoys organizing, writing and coordinating with people.', 4),
    ('education', 'Teaching and Helping Others Learn', 'Enjoys explaining, guiding and working with learners.', 5)
  on conflict do nothing;

  insert into public.assessment_questions (prompt, help_text, allow_multiple, max_choices, display_order)
  values
    ('Which of these activities do you enjoy most?', 'Choose up to two.', true, 2, 1),
    ('Which school subject do you look forward to the most?', null, false, null, 2),
    ('In a group project, which role do you usually take?', null, false, null, 3),
    ('Which workplace sounds most like you?', null, false, null, 4),
    ('Which problem would you most like to solve?', null, false, null, 5),
    ('Which skills would you like to build?', 'Choose up to two.', true, 2, 6),
    ('How would you like to spend most of your workday?', null, false, null, 7);

  with opts as (
    select * from (values
      (1, 1, 'Fixing gadgets or trying out new apps and games', '{"technology": 3}'::jsonb),
      (1, 2, 'Selling things or planning a small business', '{"business": 3}'),
      (1, 3, 'Keeping track of money, savings or allowances', '{"finance": 3}'),
      (1, 4, 'Organizing files, schedules or events', '{"communication_admin": 3}'),
      (1, 5, 'Explaining lessons to classmates or younger kids', '{"education": 3}'),
      (2, 1, 'Computer or ICT', '{"technology": 3}'),
      (2, 2, 'Mathematics', '{"finance": 2, "technology": 1}'),
      (2, 3, 'Entrepreneurship or business', '{"business": 3}'),
      (2, 4, 'English and communication', '{"communication_admin": 2, "education": 1}'),
      (2, 5, 'Any subject, as long as I can help others understand it', '{"education": 3}'),
      (3, 1, 'The one who handles the computer, slides and design', '{"technology": 3}'),
      (3, 2, 'The leader who divides the tasks and keeps everyone on track', '{"business": 2, "communication_admin": 1}'),
      (3, 3, 'The one who tracks the budget and expenses', '{"finance": 3}'),
      (3, 4, 'The one who writes, edits and organizes the report', '{"communication_admin": 3}'),
      (3, 5, 'The one who explains the topic so everyone understands', '{"education": 3}'),
      (4, 1, 'An IT department or a technology company', '{"technology": 3}'),
      (4, 2, 'My own business or a sales team', '{"business": 3}'),
      (4, 3, 'A bank, cooperative or finance office', '{"finance": 3}'),
      (4, 4, 'A busy office that handles records and people', '{"communication_admin": 3}'),
      (4, 5, 'A classroom or a learning center', '{"education": 3}'),
      (5, 1, 'A slow or broken computer system', '{"technology": 3}'),
      (5, 2, 'How a small store can earn more', '{"business": 2, "finance": 1}'),
      (5, 3, 'How a family can budget its income', '{"finance": 3}'),
      (5, 4, 'A messy filing system that wastes everyone''s time', '{"communication_admin": 3}'),
      (5, 5, 'A child who is struggling to read', '{"education": 3}'),
      (6, 1, 'Programming and building apps', '{"technology": 3}'),
      (6, 2, 'Selling, negotiating and leading people', '{"business": 3}'),
      (6, 3, 'Analyzing numbers and financial reports', '{"finance": 3}'),
      (6, 4, 'Writing, keyboarding and organizing information', '{"communication_admin": 3}'),
      (6, 5, 'Teaching, guiding and being patient with learners', '{"education": 3}'),
      (7, 1, 'Working with computers and data', '{"technology": 2, "finance": 1}'),
      (7, 2, 'Meeting clients and making deals', '{"business": 3}'),
      (7, 3, 'Reviewing figures and financial records', '{"finance": 3}'),
      (7, 4, 'Coordinating with people and handling documents', '{"communication_admin": 3}'),
      (7, 5, 'Working with children and young learners', '{"education": 3}')
    ) as v(q, o, label, weights)
  ),
  inserted as (
    insert into public.assessment_options (question_id, label, display_order)
    select (select q.id from public.assessment_questions q where q.display_order = opts.q), opts.label, opts.o
      from opts
    returning id, question_id, label
  )
  insert into public.assessment_option_weights (option_id, category_id, weight)
  select ins.id, cat.id, w.value::smallint
    from inserted ins
    join public.assessment_questions q on q.id = ins.question_id
    join opts on opts.q = q.display_order and opts.label = ins.label
   cross join lateral jsonb_each_text(opts.weights) as w
    join public.interest_categories cat on cat.slug = w.key;
end;
$$;

insert into public.program_interest_categories (program_id, category_id, weight)
select (select p.id from public.programs p where p.program_code = v.prog),
       (select c.id from public.interest_categories c where c.slug = v.slug),
       v.weight
from (values
  ('BSIT', 'technology', 5), ('BSIT', 'business', 1),
  ('BSBA-FM', 'finance', 5), ('BSBA-FM', 'business', 4), ('BSBA-FM', 'communication_admin', 1),
  ('BEEd', 'education', 5), ('BEEd', 'communication_admin', 2),
  ('BSBA-OM', 'business', 5), ('BSBA-OM', 'finance', 2), ('BSBA-OM', 'communication_admin', 1),
  ('BSEd-ENG', 'education', 5), ('BSEd-ENG', 'communication_admin', 3)
) as v(prog, slug, weight);

-- -----------------------------------------------------------------------------
-- Information hub: glossary, FAQs and links (general content, not sample)
-- -----------------------------------------------------------------------------
insert into public.glossary_terms (term, definition, related_terms, is_published)
values
  ('Unit', 'A measure of how much a subject counts toward your degree. A 3-unit lecture subject usually meets about three hours a week.', array['Lecture unit', 'Laboratory unit'], true),
  ('Lecture unit', 'The part of a subject''s units taught through class discussions and lectures.', array['Unit'], true),
  ('Laboratory unit', 'The part of a subject''s units spent on hands-on work in a laboratory, studio or field. One laboratory unit usually means more contact hours than one lecture unit.', array['Unit'], true),
  ('Prerequisite', 'A subject you must pass before you can enroll in another subject.', array['Corequisite'], true),
  ('Corequisite', 'A subject you must take in the same term as another subject.', array['Prerequisite'], true),
  ('Curriculum', 'The official list of subjects, arranged by year level and term, that students must complete to finish a program.', array['Curriculum version'], true),
  ('Curriculum version', 'A specific edition of a program''s curriculum, effective from a stated school year. Students usually follow the version in effect when they entered the program.', array['Curriculum'], true),
  ('Semester', 'One of the two main terms of a school year, usually about 18 weeks long.', array['Summer term'], true),
  ('Summer term', 'A short term after the second semester. Some programs schedule subjects such as the practicum here.', array['Semester'], true),
  ('Year level', 'Your standing in the program, from first year to fourth year or higher.', '{}', true),
  ('General Education (GE)', 'Subjects every college student takes regardless of program, such as communication, mathematics, history and ethics.', '{}', true),
  ('Major subject', 'A subject in your program''s area of specialization.', array['Elective'], true),
  ('Professional education', 'Subjects that build the knowledge and skills of a profession, such as teaching methods in education programs.', '{}', true),
  ('Elective', 'A subject chosen from a set of options, letting you explore a particular interest.', array['Major subject'], true),
  ('NSTP', 'The National Service Training Program, required of college students under Republic Act No. 9163. It builds civic consciousness through community service, literacy training or military training.', '{}', true),
  ('PATHFIT', 'Physical Activity Towards Health and Fitness: the physical education subjects required in college.', '{}', true),
  ('Practicum', 'Supervised work experience in a real workplace, also called on-the-job training (OJT) or internship.', array['Capstone project'], true),
  ('Capstone project', 'A final project, usually done in a team, where students apply what they learned to solve a real problem.', array['Practicum'], true),
  ('Licensure examination', 'A government examination, given by the Professional Regulation Commission (PRC), that graduates of some programs must pass before they can practice their profession.', '{}', true),
  ('CHED', 'The Commission on Higher Education, the government agency that sets policies and standards for higher education programs in the Philippines.', '{}', true),
  ('Academic year', 'The school year, written with two years such as 2026-2027.', '{}', true),
  ('Simplified description', 'A plain-language explanation written for students. It helps you understand a subject but does not replace the official subject description.', '{}', true)
on conflict do nothing;

insert into public.faqs (question, answer, category, display_order, is_published)
select v.question, v.answer, v.category, v.ord, true
from (values
  ('What is OMSU-GUIDE?', 'OMSU-GUIDE is an academic program discovery and curriculum information system for Occidental Mindoro State University – Mamburao Campus. It helps students and parents explore programs, subjects, curricula and career paths.', 'platform', 1),
  ('Is the information on this site official?', 'Records go live only after the responsible department submits them and a content administrator reviews and approves them. Sample records are clearly labeled as samples. For admission, enrollment and grading concerns, always confirm with the proper campus office.', 'platform', 2),
  ('Does the interest check decide which program I should take?', 'No. The interest check only suggests programs that match the interests you chose. Talk with the Guidance Office, your family and the departments before you decide.', 'platform', 3),
  ('Are my interest check answers saved?', 'No. Your answers are used only to work out your suggestions and are not stored. The interest check does not ask for your name or any other personal information.', 'platform', 4),
  ('How do I report incorrect information?', 'Use the Report a mistake link on any program, subject or curriculum page, or in the footer of every page, and describe what is wrong. An email address is optional and is used only to reply to your report.', 'platform', 5),
  ('What does a prerequisite mean?', 'A prerequisite is a subject you must pass before taking another subject. On a curriculum page, each subject lists its prerequisites.', 'curriculum', 6),
  ('Why are there different curriculum versions?', 'Programs update their curricula over time. Each version shows the school year it took effect. Students usually follow the version in effect when they started the program.', 'curriculum', 7),
  ('What is the difference between the official and the simplified description?', 'The official description is the formal course description. The simplified description explains the same subject in plain language for students and does not replace the official one.', 'curriculum', 8),
  ('Where can I find admission requirements and schedules?', 'Admission details on program pages are for orientation only. Confirm current requirements and schedules with the Admission Office or the Office of the Registrar.', 'admission', 9)
) as v(question, answer, category, ord)
where not exists (select 1 from public.faqs f where lower(f.question) = lower(v.question));

insert into public.external_links (label, url, description, category, display_order, is_published)
select v.label, v.url, v.descr, v.category, v.ord, true
from (values
  ('Commission on Higher Education (CHED)', 'https://ched.gov.ph', 'Policies, standards and recognized programs in Philippine higher education.', 'government', 1),
  ('Professional Regulation Commission (PRC)', 'https://www.prc.gov.ph', 'Licensure examinations and professional regulation, including the LET for teachers.', 'government', 2),
  ('UniFAST', 'https://unifast.gov.ph', 'Free tertiary education and student financial assistance programs.', 'scholarship', 3),
  ('National Privacy Commission', 'https://privacy.gov.ph', 'Your data privacy rights under Republic Act No. 10173.', 'government', 4)
) as v(label, url, descr, category, ord)
where not exists (select 1 from public.external_links l where l.url = v.url);

-- -----------------------------------------------------------------------------
-- Campus directory and announcements (sample)
-- -----------------------------------------------------------------------------
insert into public.campus_offices (name, office_type, description, location, office_hours, services, display_order, is_published, is_sample)
values
  ('Office of the Registrar', 'office', 'Handles enrollment records, transcripts, certifications and other student records.', 'Administration building (sample)', 'Monday to Friday, 8:00 AM to 5:00 PM (sample)', array['Enrollment records', 'Transcript of records', 'Certifications'], 1, true, true),
  ('Admission Office', 'office', 'Assists applicants with admission requirements and entrance procedures.', 'Administration building (sample)', 'Monday to Friday, 8:00 AM to 5:00 PM (sample)', array['Admission inquiries', 'Application processing'], 2, true, true),
  ('Guidance and Counseling Office', 'office', 'Provides counseling, career guidance and help with choosing a program.', 'Student center (sample)', 'Monday to Friday, 8:00 AM to 5:00 PM (sample)', array['Career guidance', 'Counseling', 'Program choice consultation'], 3, true, true),
  ('Office of Student Affairs and Services', 'office', 'Supports student organizations, scholarships and student welfare.', 'Student center (sample)', 'Monday to Friday, 8:00 AM to 5:00 PM (sample)', array['Scholarship assistance', 'Student organizations', 'Student ID'], 4, true, true),
  ('Library', 'facility', 'Provides books, references, internet access and study areas.', 'Library building (sample)', 'Monday to Friday, 8:00 AM to 5:00 PM (sample)', array['Book borrowing', 'Research assistance', 'Study area'], 5, true, true),
  ('Campus Clinic', 'service', 'Provides basic health services and first aid.', 'Administration building (sample)', 'Monday to Friday, 8:00 AM to 5:00 PM (sample)', array['First aid', 'Health consultation', 'Medical certificates'], 6, true, true);

insert into public.announcements (title, content, category, start_date, status, published_at, is_sample)
values
  ('Welcome to OMSU-GUIDE (sample announcement)', 'This is a sample announcement for demonstration. Verified campus announcements will appear here once authorized staff post them.', 'general', now(), 'published', now(), true),
  ('Sample: How to read a curriculum', 'Open any program and choose View curriculum to see its subjects by year level and semester, with units and prerequisites. This sample announcement will be removed together with the other sample data.', 'academic', now(), 'published', now(), true);

-- -----------------------------------------------------------------------------
-- Submissions waiting for review, so the review queue can be tried right away
-- -----------------------------------------------------------------------------
insert into public.review_requests (entity_type, entity_id, change_type, department_id, entity_label, summary,
                                    proposed_changes, base_values, status, submitted_at, is_sample)
select 'curriculum_version', cv.id, 'create', p.department_id, p.program_code || ' · ' || cv.version_name,
       'First-year subjects of the new BSBA-OM curriculum (sample submission).', null::jsonb, null::jsonb,
       'submitted', now() - interval '2 days', true
  from public.curriculum_versions cv join public.programs p on p.id = cv.program_id
 where cv.version_name = 'BSBA-OM Curriculum 2026'
union all
select 'program', p.id, 'create', p.department_id, p.program_code || ' · ' || p.program_name,
       'Proposal for a new program (sample submission).', null::jsonb, null::jsonb,
       'submitted', now() - interval '1 day', true
  from public.programs p
 where p.program_code = 'BSEd-ENG'
union all
select 'subject', s.id, 'update', s.department_id, s.subject_code || ' · ' || s.subject_name,
       'Clarify the simplified description and add a sample project (sample submission).',
       jsonb_build_object(
         'simplified_description', 'You build real websites, from page layout to forms that save information in a database.',
         'sample_projects', to_jsonb(s.sample_projects || array['Event registration site for a student organization'])),
       jsonb_build_object(
         'simplified_description', s.simplified_description,
         'sample_projects', to_jsonb(s.sample_projects)),
       'submitted', now() - interval '3 hours', true
  from public.subjects s
 where s.subject_code = 'IT 206';

-- -----------------------------------------------------------------------------
-- Summary
-- -----------------------------------------------------------------------------
select cv.version_name, cv.status,
       (select count(*) from public.curriculum_subjects cs where cs.curriculum_version_id = cv.id) as subjects,
       (select count(*) from public.subject_prerequisites sp
          join public.curriculum_subjects cs on cs.id = sp.curriculum_subject_id
         where cs.curriculum_version_id = cv.id) as requisites,
       (select sum(s.units) from public.curriculum_subjects cs join public.subjects s on s.id = cs.subject_id
         where cs.curriculum_version_id = cv.id) as total_units
  from public.curriculum_versions cv
 where cv.is_sample
 order by cv.version_name;

commit;
