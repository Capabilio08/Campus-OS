-- 042: hostel blocks and rooms, and bus routes and stops, can now be removed when empty (the app checks nobody is using them first).
grant delete on hostel.blocks, hostel.rooms, transport.stops, transport.routes, transport.route_papers to erp_app;
