def generate(rnd):
    # everything in one pile: the most moves there can be
    t = 10000
    print(t)
    for _ in range(t):
        piles = [3 * rnd.randint(10 ** 8, 333333333), 0, 0]
        rnd.shuffle(piles)
        print(*piles)
