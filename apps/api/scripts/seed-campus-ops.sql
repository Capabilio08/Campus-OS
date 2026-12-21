-- Sample data for transport, hostel, mess, library, placements, payments and exam schedules.
-- Run once against a demo college. Uses the existing students, fee ledger and curriculum; all company and book names are made up.
do $seed$
declare c uuid := (select id from platform.colleges order by id limit 1);
begin
  -- transport: one route per bus_route already used by students, with stops
  insert into transport.routes(college_id, name, vehicle_no, driver_name, driver_phone, capacity, insurance_expiry, fitness_expiry)
  select c, r.bus_route, 'AP 31 TX ' || (4100 + row_number() over (order by r.bus_route)),
         (array['K. Srinivas','M. Ramesh','P. Naidu','B. Appalaraju','S. Chinna','G. Venkat'])[1 + (row_number() over (order by r.bus_route))::int % 6],
         '90000' || lpad((11000 + row_number() over (order by r.bus_route))::text, 5, '0'), 50,
         current_date + ((array[20, 140, 260, 75, 330, 200])[1 + (row_number() over (order by r.bus_route))::int % 6]),
         current_date + ((array[400, 25, 180, 300, 90, 210])[1 + (row_number() over (order by r.bus_route))::int % 6])
  from (select distinct bus_route from campus.student_services where bus_route is not null) r
  on conflict do nothing;
  insert into transport.stops(college_id, route_id, name, seq, pickup_time)
  select c, rt.id, s.bus_stop, row_number() over (partition by s.bus_route order by s.bus_stop)::int,
         time '06:30' + (row_number() over (partition by s.bus_route order by s.bus_stop) * interval '9 minutes')
  from (select distinct bus_route, bus_stop from campus.student_services where bus_route is not null and bus_stop is not null) s
  join transport.routes rt on rt.name = s.bus_route and rt.college_id = c
  on conflict do nothing;

  -- hostel: blocks and rooms from where students already live
  insert into hostel.blocks(college_id, name, kind)
  select c, ss.hostel_block,
         case when avg((st.gender = 'female')::int) > .8 then 'girls' when avg((st.gender = 'female')::int) < .2 then 'boys' else 'mixed' end
  from campus.student_services ss join sis.students st on st.id = ss.student_id
  where ss.hostel_block is not null group by ss.hostel_block on conflict do nothing;
  insert into hostel.rooms(college_id, block_id, room_no, capacity)
  select c, b.id, x.room_no, greatest(3, x.n)
  from (select hostel_block, room_no, count(*)::int n from campus.student_services where hostel_block is not null and room_no is not null group by 1, 2) x
  join hostel.blocks b on b.name = x.hostel_block and b.college_id = c on conflict do nothing;
  insert into hostel.mess_menu(college_id, weekday, meal, items)
  select c, d, m.meal, m.items[1 + (d - 1) % array_length(m.items, 1)]
  from generate_series(1, 7) d,
       (values ('breakfast', array['Idli, sambar, chutney','Pongal, vada','Dosa, tomato chutney','Upma, banana','Poori, potato curry','Bread omelette, tea','Aloo paratha, curd']),
               ('lunch', array['Rice, dal, rasam, cabbage fry','Veg biryani, raita','Rice, sambar, beans poriyal','Rice, chicken curry (veg: paneer)','Rice, dal fry, aloo curry','Lemon rice, curd rice','Rice, rajma, papad']),
               ('snacks', array['Tea, biscuits','Sundal','Bajji','Fruit, milk','Samosa','Tea, mixture','Corn chaat']),
               ('dinner', array['Chapati, dal tadka','Rice, egg curry (veg: mixed curry)','Fried rice, manchurian','Chapati, paneer butter masala','Rice, sambar, fry','Pulao, raita','Dosa, chutney'])) as m(meal, items)
  on conflict do nothing;
  insert into hostel.complaints(college_id, student_id, category, body, status, created_at, resolved_at)
  select c, s.id, (array['mess','room','maintenance','other'])[1 + (i % 4)],
         (array['Dinner was served cold on Tuesday','Ceiling fan makes noise at night','Water supply is low on the second floor','Wi-Fi in the corridor is slow','Washing machine is out of order','Window latch is broken'])[1 + (i % 6)],
         case when i % 3 = 0 then 'resolved' else 'open' end, now() - (i || ' days')::interval, case when i % 3 = 0 then now() - ((i - 1) || ' days')::interval end
  from (select id, (row_number() over ())::int i from (select st.id from sis.students st join campus.student_services ss on ss.student_id = st.id where ss.residence = 'hostel' order by random() limit 24) q0) s;

  -- library
  insert into library.books(college_id, isbn, title, author, category, copies, shelf)
  select c, '978' || lpad((1000000 + i)::text, 9, '0'),
         (array['Introduction to','Principles of','Fundamentals of','Advanced','Applied','A Practical Guide to'])[1 + (i % 6)] || ' ' ||
         (array['Data Structures','Operating Systems','Database Systems','Machine Learning','Digital Electronics','Thermodynamics','Engineering Mathematics','Computer Networks','Marketing Management','Financial Accounting','Structural Analysis','Control Systems','Software Engineering','Cyber Security','Organic Chemistry'])[1 + (i % 15)],
         (array['R. Sharma','K. Iyer','A. Mehta','S. Banerjee','P. Reddy','M. Kulkarni','D. Nair','V. Patel'])[1 + (i % 8)] || ' & ' || (array['T. Singh','L. Fernandes','J. Das','H. Rao'])[1 + (i % 4)],
         (array['Computer Science','Computer Science','Electronics','Mechanical','Mathematics','Management','Civil','Science'])[1 + (i % 8)],
         2 + (i % 5), 'Rack ' || (1 + i % 24)
  from generate_series(1, 300) i on conflict do nothing;
  insert into library.issues(college_id, book_id, student_id, issued_on, due_on, returned_on, fine)
  select c, b.id, s.id, d.issued, d.issued + 14,
         case when d.i % 10 < 6 then d.issued + 8 + (d.i % 12) end,
         case when d.i % 10 < 6 and (8 + (d.i % 12)) > 14 then ((8 + (d.i % 12)) - 14) * 2 else 0 end
  from (select i, current_date - (i % 55) issued from generate_series(1, 700) i) d
  join lateral (select id from library.books where college_id = c order by md5(id::text || d.i::text) limit 1) b on true
  join lateral (select id from sis.students where college_id = c order by md5(id::text || d.i::text || 'x') limit 1) s on true;

  -- placements
  insert into placement.companies(college_id, name, sector, city)
  select c, n.name, n.sector, n.city from (values
    ('Northwind Systems','IT services','Hyderabad'),('Helix Analytics','Data and AI','Bengaluru'),('Orbit Cloudworks','Cloud','Pune'),
    ('Meridian Finserv','Banking technology','Mumbai'),('Kestrel Motors','Automotive','Chennai'),('Bluepeak Infra','Construction','Visakhapatnam'),
    ('Lumen Retail','Retail','Hyderabad'),('Vertex Semiconductors','Electronics','Bengaluru'),('Sunrise Pharma','Pharma','Hyderabad'),
    ('Granite Consulting','Consulting','Gurugram'),('Pixelforge Studios','Software products','Bengaluru'),('Tidal Logistics','Logistics','Visakhapatnam')) as n(name, sector, city)
  on conflict do nothing;
  insert into placement.drives(college_id, company_id, role, ctc_lpa, drive_on, min_cgpa, status)
  select c, co.id, d.role, d.ctc, current_date + d.off, d.cg, case when d.off < -3 then 'completed' when d.off <= 0 then 'ongoing' else 'upcoming' end
  from (select name, role, ctc, off, cg from (values
    ('Northwind Systems','Associate software engineer',4.5,-40,6.0),('Helix Analytics','Data analyst',7.2,-33,7.0),('Orbit Cloudworks','Cloud engineer',8.5,-27,7.0),
    ('Meridian Finserv','Technology analyst',6.0,-21,6.5),('Kestrel Motors','Graduate engineer trainee',4.2,-18,6.0),('Bluepeak Infra','Site engineer',3.8,-14,6.0),
    ('Lumen Retail','Business analyst',5.5,-9,6.5),('Vertex Semiconductors','Design engineer',9.0,-6,7.5),('Sunrise Pharma','Process associate',3.6,-1,6.0),
    ('Granite Consulting','Analyst',10.5,0,7.5),('Pixelforge Studios','Frontend engineer',7.8,6,7.0),('Tidal Logistics','Operations trainee',3.9,12,6.0),
    ('Northwind Systems','Test engineer',4.0,18,6.0),('Helix Analytics','ML engineer',11.0,25,7.5)) as t(name, role, ctc, off, cg)) d
  join placement.companies co on co.name = d.name and co.college_id = c;
  insert into placement.applications(college_id, drive_id, student_id, status)
  select c, dr.id, s.id,
         case when dr.status = 'registration_open' then 'applied'
              when s.rn % 10 < 2 then 'offered' when s.rn % 10 < 5 then 'shortlisted' when s.rn % 10 < 8 then 'rejected' else 'applied' end
  from placement.drives dr
  join lateral (select id, (row_number() over ())::int rn from (select st.id from sis.students st
                  where st.college_id = c order by md5(st.id::text || dr.id::text) limit 36) q) s on true
  where dr.college_id = c on conflict do nothing;

  -- payments: one per paid ledger row; most reconciled, a few waiting or unmatched
  insert into fin.payments(college_id, student_id, ledger_id, amount, method, reference, status, paid_at, reconciled, reconciled_at)
  select l.college_id, l.student_id, l.id, l.amount_paid,
         (array['upi','upi','upi','card','netbanking','cash','cheque'])[1 + (abs(hashtext(l.id::text)) % 7)],
         case when abs(hashtext(l.id::text)) % 7 < 5 then 'TXN' || upper(substr(md5(l.id::text), 1, 10)) end,
         'settled', coalesce(l.paid_on, current_date)::timestamptz + interval '11 hours',
         abs(hashtext(l.id::text)) % 100 >= 6, case when abs(hashtext(l.id::text)) % 100 >= 6 then coalesce(l.paid_on, current_date)::timestamptz + interval '2 days' end
  from fin.fee_ledger l where l.college_id = c and l.amount_paid > 0;
  insert into fin.payments(college_id, student_id, ledger_id, amount, method, reference, status, paid_at, reconciled)
  select c, st.id, null, 25000 + (i % 5) * 5000, 'upi', 'TXN' || upper(substr(md5('p' || i), 1, 10)), case when i % 2 = 0 then 'pending' else 'failed' end, now() - (i || ' days')::interval, false
  from (select id, (row_number() over ())::int i from (select id from sis.students where college_id = c order by random() limit 14) q1) st;

  -- exam timetable for the next two weeks: first-semester courses of each program
  insert into exam.schedule(college_id, program_id, course_id, semester, exam_on, session, room)
  select c, e.program_id, e.course_id, e.semester, current_date + 4 + (e.k * 2 % 14), case when e.k % 2 = 0 then 'FN' else 'AN' end, 'Hall ' || (1 + e.k % 6)
  from (select program_id, course_id, semester, (row_number() over (partition by program_id order by course_id))::int k
        from acad.curriculum_entries where college_id = c and semester = 7) e
  where e.k <= 5 on conflict do nothing;
end $seed$;
