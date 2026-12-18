import json
from pathlib import Path
from web3 import Web3
import sandbox

def set_balance(web3: Web3, address: str, amount: int):
    web3.provider.make_request("anvil_setBalance", [address, amount])

def deploy(web3: Web3, deployer_address: str, deployer_privateKey: str, player_address: str) -> str:

    # load compiled Setup
    contract_info = json.loads(Path("compiled/Setup.sol/Setup.json").read_text())
    abi      = contract_info["abi"]
    bytecode = contract_info["bytecode"]["object"]

    contract = web3.eth.contract(abi=abi, bytecode=bytecode)

    # Setup constructor needs 20 ETH
    txn = contract.constructor().build_transaction({
        "from":  deployer_address,
        "nonce": web3.eth.get_transaction_count(deployer_address),
        "value": Web3.to_wei(20, "ether"),
    })

    signed  = web3.eth.account.sign_transaction(txn, deployer_privateKey)
    tx_hash = web3.eth.send_raw_transaction(signed.raw_transaction)
    rcpt    = web3.eth.wait_for_transaction_receipt(tx_hash)

    # give player 1 ETH for gas
    set_balance(web3, player_address, Web3.to_wei(1, "ether"))

    return rcpt.contractAddress

def pre_tx_hook(data, node_info):
    return 200, ""

def post_tx_hook(data, response, node_info):
    return 200, ""

app = sandbox.run_launcher(
    deploy,
    pre_tx_hook=pre_tx_hook,
    post_tx_hook=post_tx_hook
)