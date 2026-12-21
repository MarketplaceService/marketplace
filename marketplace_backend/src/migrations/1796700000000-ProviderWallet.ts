import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProviderWallet1796700000000 implements MigrationInterface {
  name = 'ProviderWallet1796700000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      -- NULL preserves the COD exemption on all bookings created before rollout.
      ALTER TABLE booking ADD cod_fee bigint CHECK (cod_fee >= 0);

      CREATE TABLE provider_wallet (
        provider_id uuid PRIMARY KEY REFERENCES provider_profile ON DELETE CASCADE,
        balance bigint NOT NULL DEFAULT 0,
        held bigint NOT NULL DEFAULT 0 CHECK (held BETWEEN 0 AND balance),
        debt integer NOT NULL DEFAULT 0 CHECK (debt >= 0),
        reserved integer NOT NULL DEFAULT 0 CHECK (reserved BETWEEN 0 AND 100000 - debt)
      );
      CREATE FUNCTION init_provider_wallet() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          INSERT INTO provider_wallet(provider_id) VALUES (NEW.id);
          RETURN NEW;
        END
      $$;
      CREATE TRIGGER provider_wallet_init AFTER INSERT ON provider_profile
        FOR EACH ROW EXECUTE FUNCTION init_provider_wallet();
      INSERT INTO provider_wallet(provider_id) SELECT id FROM provider_profile;

      CREATE TABLE wallet_cod (
        booking_id uuid PRIMARY KEY REFERENCES booking ON DELETE CASCADE,
        provider_id uuid NOT NULL REFERENCES provider_wallet ON DELETE CASCADE,
        cash bigint NOT NULL CHECK (cash >= 0),
        credit integer NOT NULL CHECK (credit >= 0),
        outstanding integer NOT NULL DEFAULT 0 CHECK (outstanding BETWEEN 0 AND credit),
        state text NOT NULL CHECK (state IN ('held','charged','released','refunded')),
        charged_at timestamptz
      );
      CREATE INDEX wallet_cod_provider ON wallet_cod(provider_id, state, charged_at);

      CREATE TABLE wallet_entry (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        provider_id uuid NOT NULL REFERENCES provider_wallet ON DELETE CASCADE,
        booking_id uuid REFERENCES booking ON DELETE SET NULL,
        kind text NOT NULL,
        amount bigint NOT NULL CHECK (amount >= 0),
        cod_collected bigint NOT NULL DEFAULT 0,
        before_state jsonb NOT NULL,
        after_state jsonb NOT NULL,
        request_id uuid,
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        UNIQUE(provider_id,request_id)
      );
      CREATE INDEX wallet_history ON wallet_entry(provider_id, id DESC);
      CREATE UNIQUE INDEX wallet_single_event ON wallet_entry(booking_id,kind)
        WHERE kind IN ('settlement','charge','refund');
      CREATE TABLE wallet_repayment (
        id uuid PRIMARY KEY,
        provider_id uuid NOT NULL REFERENCES provider_wallet ON DELETE CASCADE,
        amount integer NOT NULL CHECK (amount BETWEEN 1 AND 100000),
        mode text NOT NULL CHECK (mode IN ('DEMO','PAYOS_LIVE')),
        order_code bigint UNIQUE NOT NULL,
        link_id text UNIQUE,
        checkout_url text,
        expires_at timestamptz NOT NULL,
        status text NOT NULL CHECK (status IN ('pending','paid','closed','review')),
        applied integer NOT NULL DEFAULT 0 CHECK (applied BETWEEN 0 AND amount),
        received bigint NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX wallet_pending ON wallet_repayment(provider_id) WHERE status='pending';
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      DROP TABLE wallet_repayment, wallet_entry, wallet_cod;
      DROP TRIGGER provider_wallet_init ON provider_profile;
      DROP FUNCTION init_provider_wallet();
      DROP TABLE provider_wallet;
      ALTER TABLE booking DROP COLUMN cod_fee;
    `);
  }
}
