"""The rifle in the player's hands. See rifle_shape.py for the shape and its sources."""
import os
import sys

sys.path.append(os.path.dirname(__file__))
import rifle_shape

rifle_shape.make("rifle", 1, 512, with_clip=True)
