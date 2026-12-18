FROM dimasmaualana/eth:latest

COPY deploy/ /home/ctf/
COPY contracts /tmp/contracts

RUN true \
    && cd /home/ctf \
    && pip install -r requirements.txt --break-system-packages \
    && cd /tmp/contracts \
    && forge build --out /home/ctf/compiled \
    && rm -rf /tmp/contracts \
    && true

RUN sed -i 's/generate_mnemonic(12, "english")/generate_mnemonic(12, Language.ENGLISH)/; s/^from eth_account.hdaccount import generate_mnemonic$/from eth_account.hdaccount import generate_mnemonic\nfrom eth_account.types import Language/' /usr/lib/python/sandbox/blockchain_manager.py \
    && grep -n "Language" /usr/lib/python/sandbox/blockchain_manager.py
    #test
