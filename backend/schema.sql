CREATE TABLE students(
 id TEXT PRIMARY KEY CHECK(id BETWEEN 'S01' AND 'S20' AND id GLOB 'S[0-9][0-9]'),
 display_name TEXT NOT NULL,agent_name TEXT NOT NULL,building TEXT NOT NULL,dorm_room TEXT NOT NULL,
 phone_mock TEXT NOT NULL,schedule_json TEXT NOT NULL,personality TEXT NOT NULL,willingness INTEGER NOT NULL,
 privacy_policy_json TEXT NOT NULL DEFAULT '{}',credit_score INTEGER NOT NULL DEFAULT 80,
 fulfillment_rate_bp INTEGER NOT NULL DEFAULT 10000,is_virtual INTEGER NOT NULL DEFAULT 1 CHECK(is_virtual=1)
) STRICT;
CREATE TABLE wallets(
 student_id TEXT PRIMARY KEY REFERENCES students,initial_grant INTEGER NOT NULL DEFAULT 20000 CHECK(initial_grant=20000),
 available INTEGER NOT NULL DEFAULT 20000 CHECK(available>=0), frozen INTEGER NOT NULL DEFAULT 0 CHECK(frozen>=0),
 per_order_limit INTEGER NOT NULL DEFAULT 5000 CHECK(per_order_limit BETWEEN 1 AND 5000),
 daily_limit INTEGER NOT NULL DEFAULT 15000 CHECK(daily_limit BETWEEN 100 AND 30000),
 limit_version INTEGER NOT NULL DEFAULT 1 CHECK(limit_version>=1),updated_at INTEGER NOT NULL
) STRICT;
CREATE TABLE mutual_orders(
 id INTEGER PRIMARY KEY,client_order_id TEXT NOT NULL UNIQUE,requester_id TEXT NOT NULL REFERENCES students,
 helper_id TEXT REFERENCES students CHECK(helper_id IS NULL OR helper_id<>requester_id),
 template_code TEXT NOT NULL,title TEXT NOT NULL,reward INTEGER NOT NULL CHECK(reward BETWEEN 1 AND 5000),
 status TEXT NOT NULL CHECK(status IN ('OPEN','IN_PROGRESS','DELIVERED_PENDING_CONFIRM','RELEASED','REFUNDED_CANCELLED','REFUNDED_TIMEOUT','DISPUTED','REFUNDED_DISPUTE','RELEASED_DISPUTE','SPLIT_DISPUTE')),
 version INTEGER NOT NULL CHECK(version>=1),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL CHECK(expires_at>created_at),biz_day INTEGER AS ((created_at+28800)/86400) STORED,
 last_actor TEXT NOT NULL,last_event TEXT NOT NULL,delivery_code TEXT,dispute_code TEXT,decision_code TEXT,
 helper_bps INTEGER,helper_amount INTEGER,requester_refund INTEGER,
 CHECK((status IN ('OPEN','REFUNDED_CANCELLED','REFUNDED_TIMEOUT'))=(helper_id IS NULL)),
 CHECK(dispute_code IS NOT NULL OR (status IN ('DELIVERED_PENDING_CONFIRM','RELEASED'))=(delivery_code IS NOT NULL)),
 CHECK((status IN ('DISPUTED','REFUNDED_DISPUTE','RELEASED_DISPUTE','SPLIT_DISPUTE'))=(dispute_code IS NOT NULL)),
 CHECK(decision_code IS CASE status WHEN 'REFUNDED_DISPUTE' THEN 'REFUND' WHEN 'RELEASED_DISPUTE' THEN 'RELEASE' WHEN 'SPLIT_DISPUTE' THEN 'SPLIT' END),
 CHECK(CASE WHEN status IN ('OPEN','IN_PROGRESS','DELIVERED_PENDING_CONFIRM','DISPUTED') THEN
 helper_amount IS NULL AND requester_refund IS NULL AND helper_bps IS NULL
 ELSE helper_amount IS NOT NULL AND helper_bps IS NOT NULL AND requester_refund IS reward-helper_amount
 AND helper_amount=reward*helper_bps/10000 AND CASE WHEN status='SPLIT_DISPUTE' THEN
 helper_bps BETWEEN 1 AND 9999 AND helper_amount BETWEEN 1 AND reward-1
 WHEN status IN ('RELEASED','RELEASED_DISPUTE') THEN helper_bps=10000 ELSE helper_bps=0 END END)
) STRICT;
CREATE INDEX due ON mutual_orders(status,expires_at);
CREATE INDEX daily ON mutual_orders(requester_id,biz_day);
CREATE TABLE a2a_messages(
 id INTEGER PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES mutual_orders,version INTEGER NOT NULL,
 event_type TEXT NOT NULL CHECK(event_type IN ('ORDER_CREATED','ORDER_ACCEPTED','ORDER_DELIVERED','ORDER_CONFIRMED','ORDER_CANCELLED','ORDER_EXPIRED','DISPUTE_OPENED','DISPUTE_REFUNDED','DISPUTE_RELEASED','DISPUTE_SPLIT')),
 from_status TEXT,to_status TEXT NOT NULL,actor TEXT NOT NULL,created_at INTEGER NOT NULL,payload_json TEXT NOT NULL CHECK(json_valid(payload_json))
) STRICT;
CREATE UNIQUE INDEX one_event ON a2a_messages(order_id,version);
CREATE TABLE ledger_entries(
 id INTEGER PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES mutual_orders,version INTEGER NOT NULL,
 phase TEXT NOT NULL CHECK(phase IN ('HOLD','CLOSE')),leg INTEGER NOT NULL CHECK(leg BETWEEN 1 AND 3),
 student_id TEXT NOT NULL REFERENCES wallets,bucket TEXT NOT NULL CHECK(bucket IN ('available','frozen')),
 delta INTEGER NOT NULL CHECK(delta<>0),created_at INTEGER NOT NULL,UNIQUE(order_id,phase,leg),
 FOREIGN KEY(order_id,version) REFERENCES a2a_messages(order_id,version) DEFERRABLE INITIALLY DEFERRED
) STRICT;
CREATE TABLE reviews(order_id INTEGER NOT NULL REFERENCES mutual_orders, reviewer_id TEXT NOT NULL REFERENCES students,
 reviewee_id TEXT NOT NULL REFERENCES students, stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5),
 created_at INTEGER NOT NULL,PRIMARY KEY(order_id,reviewer_id)) STRICT;
CREATE TABLE idempotency_keys(actor TEXT,idem_key TEXT,request_sha256 TEXT NOT NULL,status_code INTEGER NOT NULL,
 response_json TEXT NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(actor,idem_key)) STRICT;

CREATE VIEW expected_legs(order_id,version,phase,leg,student_id,bucket,delta,created_at) AS
 SELECT id,1,'HOLD',1,requester_id,'available',-reward,created_at FROM mutual_orders
 UNION ALL SELECT id,1,'HOLD',2,requester_id,'frozen',reward,created_at FROM mutual_orders
 UNION ALL SELECT id,version,'CLOSE',1,requester_id,'frozen',-reward,updated_at FROM mutual_orders WHERE helper_amount IS NOT NULL
 UNION ALL SELECT id,version,'CLOSE',2,helper_id,'available',helper_amount,updated_at FROM mutual_orders WHERE helper_amount>0
 UNION ALL SELECT id,version,'CLOSE',CASE WHEN helper_amount>0 THEN 3 ELSE 2 END,requester_id,'available',requester_refund,updated_at FROM mutual_orders WHERE requester_refund>0;

CREATE TRIGGER order_start AFTER INSERT ON mutual_orders BEGIN
 SELECT CASE WHEN NEW.status!='OPEN' OR NEW.version!=1 OR NEW.created_at!=NEW.updated_at OR NEW.last_event!='ORDER_CREATED' OR NEW.last_actor!=NEW.requester_id THEN RAISE(ABORT,'INVALID_START') END;
 SELECT CASE WHEN NEW.reward>per_order_limit THEN RAISE(ABORT,'PER_ORDER_LIMIT')
 WHEN (SELECT sum(reward) FROM mutual_orders WHERE requester_id=NEW.requester_id AND biz_day=NEW.biz_day)>daily_limit THEN RAISE(ABORT,'DAILY_LIMIT')
 WHEN NEW.reward>available THEN RAISE(ABORT,'INSUFFICIENT') END FROM wallets WHERE student_id=NEW.requester_id;
 INSERT INTO ledger_entries SELECT NULL,* FROM expected_legs WHERE order_id=NEW.id;
 INSERT INTO a2a_messages VALUES(NULL,NEW.id,1,NEW.last_event,NULL,NEW.status,NEW.last_actor,NEW.created_at,json_object('reward',NEW.reward));
END;
CREATE TRIGGER order_step AFTER UPDATE ON mutual_orders BEGIN
 SELECT CASE WHEN (NEW.id,NEW.client_order_id,NEW.requester_id,NEW.template_code,NEW.title,NEW.reward,NEW.created_at,NEW.expires_at)
 IS NOT (OLD.id,OLD.client_order_id,OLD.requester_id,OLD.template_code,OLD.title,OLD.reward,OLD.created_at,OLD.expires_at)
 OR NEW.version!=OLD.version+1 OR NEW.updated_at<OLD.updated_at
 OR (OLD.helper_id IS NOT NULL AND NEW.helper_id IS NOT OLD.helper_id)
 OR (OLD.delivery_code IS NOT NULL AND NEW.delivery_code IS NOT OLD.delivery_code)
 OR (OLD.dispute_code IS NOT NULL AND NEW.dispute_code IS NOT OLD.dispute_code) THEN RAISE(ABORT,'IMMUTABLE') END;
 SELECT CASE WHEN NEW.last_event IS NOT CASE
 WHEN OLD.status='OPEN' AND NEW.updated_at>=OLD.expires_at AND NEW.status='REFUNDED_TIMEOUT' AND NEW.last_actor='SYSTEM' THEN 'ORDER_EXPIRED'
 WHEN OLD.status='OPEN' AND NEW.updated_at<OLD.expires_at AND NEW.status='IN_PROGRESS' AND NEW.last_actor=NEW.helper_id THEN 'ORDER_ACCEPTED'
 WHEN OLD.status='OPEN' AND NEW.updated_at<OLD.expires_at AND NEW.status='REFUNDED_CANCELLED' AND NEW.last_actor=OLD.requester_id THEN 'ORDER_CANCELLED'
 WHEN OLD.status='IN_PROGRESS' AND NEW.status='DELIVERED_PENDING_CONFIRM' AND NEW.last_actor=OLD.helper_id THEN 'ORDER_DELIVERED'
 WHEN OLD.status='DELIVERED_PENDING_CONFIRM' AND NEW.status='RELEASED' AND NEW.last_actor=OLD.requester_id THEN 'ORDER_CONFIRMED'
 WHEN OLD.status IN ('IN_PROGRESS','DELIVERED_PENDING_CONFIRM') AND NEW.status='DISPUTED' AND NEW.last_actor IN (OLD.helper_id,OLD.requester_id) THEN 'DISPUTE_OPENED'
 WHEN OLD.status='DISPUTED' AND NEW.last_actor='DEMO_ADMIN' THEN CASE NEW.status WHEN 'REFUNDED_DISPUTE' THEN 'DISPUTE_REFUNDED' WHEN 'RELEASED_DISPUTE' THEN 'DISPUTE_RELEASED' WHEN 'SPLIT_DISPUTE' THEN 'DISPUTE_SPLIT' END
 END THEN RAISE(ABORT,'INVALID_STEP') END;
 INSERT INTO ledger_entries SELECT NULL,* FROM expected_legs WHERE order_id=NEW.id AND version=NEW.version;
 INSERT INTO a2a_messages VALUES(NULL,NEW.id,NEW.version,NEW.last_event,OLD.status,NEW.status,NEW.last_actor,NEW.updated_at,json_object('helper_amount',NEW.helper_amount,'refund',NEW.requester_refund,'bps',NEW.helper_bps));
END;
CREATE TRIGGER leg_guard AFTER INSERT ON ledger_entries BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT * FROM expected_legs WHERE order_id=NEW.order_id AND version=NEW.version AND phase=NEW.phase AND leg=NEW.leg AND student_id=NEW.student_id AND bucket=NEW.bucket AND delta=NEW.delta AND created_at=NEW.created_at)
 OR EXISTS(SELECT * FROM a2a_messages WHERE order_id=NEW.order_id AND version=NEW.version) THEN RAISE(ABORT,'BAD_LEG') END;
 UPDATE wallets SET available=available+(NEW.bucket='available')*NEW.delta,frozen=frozen+(NEW.bucket='frozen')*NEW.delta,updated_at=NEW.created_at WHERE student_id=NEW.student_id;
END;
CREATE TRIGGER msg_i BEFORE INSERT ON a2a_messages BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT * FROM mutual_orders WHERE id=NEW.order_id AND version=NEW.version AND last_event=NEW.event_type AND status=NEW.to_status AND last_actor=NEW.actor AND updated_at=NEW.created_at)
 OR NEW.from_status IS NOT (SELECT to_status FROM a2a_messages WHERE order_id=NEW.order_id AND version=NEW.version-1)
 OR EXISTS(SELECT * FROM expected_legs WHERE order_id=NEW.order_id EXCEPT SELECT order_id,version,phase,leg,student_id,bucket,delta,created_at FROM ledger_entries WHERE order_id=NEW.order_id)
 THEN RAISE(ABORT,'BAD_EVENT') END;
END;
CREATE TRIGGER review_i BEFORE INSERT ON reviews BEGIN
 SELECT CASE WHEN NEW.reviewer_id=NEW.reviewee_id OR NOT EXISTS(SELECT * FROM mutual_orders WHERE id=NEW.order_id AND status IN ('RELEASED','RELEASED_DISPUTE','SPLIT_DISPUTE') AND NEW.reviewer_id IN (helper_id,requester_id) AND NEW.reviewee_id IN (helper_id,requester_id)) THEN RAISE(ABORT,'BAD_REVIEW') END;
END;
CREATE TRIGGER ledger_u BEFORE UPDATE ON ledger_entries BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
CREATE TRIGGER ledger_d BEFORE DELETE ON ledger_entries BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
CREATE TRIGGER msg_u BEFORE UPDATE ON a2a_messages BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
CREATE TRIGGER msg_d BEFORE DELETE ON a2a_messages BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
CREATE TRIGGER order_d BEFORE DELETE ON mutual_orders BEGIN SELECT RAISE(ABORT,'IMMUTABLE'); END;
