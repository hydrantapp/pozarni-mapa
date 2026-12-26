kill $(cat pid) 2>/dev/null; sleep .5; node server.mjs > srv.log 2>&1 & echo $! > pid; sleep 5; timeout 110 python3 e2e.py 2>&1 | tail -${1:-32}; echo ---; cat srv.log
